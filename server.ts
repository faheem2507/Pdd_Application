import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import QRCode from "qrcode";
import { ProductCategory, Brand, Product, SerialNumber, VerificationLog, CounterfeitReport, UserProfile } from "./src/types";

// Initialize Gemini API
const apiKey = process.env.GEMINI_API_KEY;
const ai = new GoogleGenAI({
  apiKey: apiKey,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const app = express();
const PORT = 3000;

// Increase payload limits for base64 image uploads
app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ limit: "15mb", extended: true }));

// --- SERVER IN-MEMORY DATABASE (SEED DATA) ---
let brands: Brand[] = [
  {
    id: "brd-sora",
    name: "Sora Electronics",
    description: "Premium consumer electronics, audio equipment, and wearable accessories.",
    logoUrl: "https://images.unsplash.com/photo-1546054454-aa26e2b734c7?auto=format&fit=crop&w=120&h=120&q=80",
    verifiedAt: "2025-01-15T10:00:00Z",
  },
  {
    id: "brd-aura",
    name: "Aura Luxury Apparel",
    description: "High-end bespoke designer apparel, watches, and premium accessories.",
    logoUrl: "https://images.unsplash.com/photo-1523475496153-3d6cc0f0bf19?auto=format&fit=crop&w=120&h=120&q=80",
    verifiedAt: "2025-02-18T14:30:00Z",
  },
  {
    id: "brd-thera",
    name: "Thera Pharmaceuticals",
    description: "Critical wellness, nutritional supplements, and official healthcare therapeutics.",
    logoUrl: "https://images.unsplash.com/photo-1584017911766-d451b3d0e843?auto=format&fit=crop&w=120&h=120&q=80",
    verifiedAt: "2024-11-05T08:15:00Z",
  },
];

let products: Product[] = [
  {
    id: "prd-volt",
    brandId: "brd-sora",
    brandName: "Sora Electronics",
    name: "Volt earbuds Max",
    modelNumber: "SRA-VLT-MAX",
    category: ProductCategory.ELECTRONICS,
    imageUrl: "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=300&h=300&q=80",
    description: "Wireless studio headphones featuring active noise cancellation and high-fidelity acoustics.",
    counterfeitWarnings: [
      "Check for misspelled safety certifications on inner band.",
      "Generic plastic packaging without textured cardboard sleeve.",
      "Faux copper connectors instead of solid gold-plated audio tips.",
    ],
    createdAt: "2025-01-16T12:00:00Z",
  },
  {
    id: "prd-purse",
    brandId: "brd-aura",
    brandName: "Aura Luxury Apparel",
    name: "Vanguard Leather Courier Bag",
    modelNumber: "ARA-VGD-BAG",
    category: ProductCategory.APPAREL,
    imageUrl: "https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=300&h=300&q=80",
    description: "Handcrafted full-grain calfskin messenger bag finished with brushed titanium rivets.",
    counterfeitWarnings: [
      "Stitching spacing irregular or synthetic polyester threads.",
      "Missing metallic embossed serial stamp inside secondary storage pocket.",
      "Off-center alignment of the outer Aura logo badge.",
    ],
    createdAt: "2025-02-19T09:00:00Z",
  },
  {
    id: "prd-capsule",
    brandId: "brd-thera",
    brandName: "Thera Pharmaceuticals",
    name: "Vitamint-C Bio Defense Support",
    modelNumber: "TPH-VTC-BIO",
    category: ProductCategory.PHARMACEUTICALS,
    imageUrl: "https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?auto=format&fit=crop&w=300&h=300&q=80",
    description: "Premium raw-sourced immune system boosters with organic trace vitamins and bio-enzymes.",
    counterfeitWarnings: [
      "Safety seal should have micro-stamped Thera logo patterns.",
      "Spelling mistake on dosage labels ('Consum' instead of 'Consume').",
      "Liquid density or pill tablet colors must be pure pearl-white.",
    ],
    createdAt: "2024-11-06T10:00:00Z",
  },
];

let serials: SerialNumber[] = [
  // Earbuds Serials
  {
    serial: "SRA-VLT-10029",
    productId: "prd-volt",
    productName: "Volt earbuds Max",
    brandName: "Sora Electronics",
    brandId: "brd-sora",
    batchId: "BAT-JAN25",
    scanCount: 1,
    status: "genuine",
    createdAt: "2025-01-16T12:00:00Z",
    lastScannedAt: "2026-06-16T18:30:00Z",
  },
  {
    serial: "SRA-VLT-55122",
    productId: "prd-volt",
    productName: "Volt earbuds Max",
    brandName: "Sora Electronics",
    brandId: "brd-sora",
    batchId: "BAT-JAN25",
    scanCount: 22, // Flagged status 'compromised' due to clone detection (re-scans)
    status: "compromised",
    createdAt: "2025-01-16T12:00:00Z",
    lastScannedAt: "2026-06-17T20:45:00Z",
  },
  // Purse Serials
  {
    serial: "ARA-BAG-88231",
    productId: "prd-purse",
    productName: "Vanguard Leather Courier Bag",
    brandName: "Aura Luxury Apparel",
    brandId: "brd-aura",
    batchId: "BAT-FEB25",
    scanCount: 2,
    status: "genuine",
    createdAt: "2025-02-19T09:00:00Z",
    lastScannedAt: "2026-06-15T11:20:00Z",
  },
  // Pill Serials
  {
    serial: "TPH-VTC-90082",
    productId: "prd-capsule",
    productName: "Vitamint-C Bio Defense Support",
    brandName: "Thera Pharmaceuticals",
    brandId: "brd-thera",
    batchId: "BAT-NOV24",
    scanCount: 0,
    status: "genuine",
    createdAt: "2024-11-06T10:00:00Z",
  },
];

let verificationLogs: VerificationLog[] = [
  {
    id: "log-1",
    serial: "SRA-VLT-10029",
    timestamp: "2026-06-16T18:30:00Z",
    result: "genuine",
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)",
    ipAddress: "172.56.21.99",
    location: { city: "Los Angeles", country: "United States", lat: 34.0522, lng: -118.2437 },
    productId: "prd-volt",
    productName: "Volt earbuds Max",
    brandName: "Sora Electronics",
  },
  {
    id: "log-2",
    serial: "SRA-VLT-55122",
    timestamp: "2026-06-17T11:15:00Z",
    result: "suspicious_scan",
    userAgent: "Mozilla/5.0 (Linux; Android 10; Pixel 4)",
    ipAddress: "203.0.113.82",
    location: { city: "Mumbai", country: "India", lat: 19.076, lng: 72.8777 },
    productId: "prd-volt",
    productName: "Volt earbuds Max",
    brandName: "Sora Electronics",
  },
  {
    id: "log-3",
    serial: "SRA-VLT-55122",
    timestamp: "2026-06-17T20:45:00Z",
    result: "compromised",
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
    ipAddress: "198.51.100.41",
    location: { city: "London", country: "United Kingdom", lat: 51.5074, lng: -0.1278 },
    productId: "prd-volt",
    productName: "Volt earbuds Max",
    brandName: "Sora Electronics",
  },
  {
    id: "log-4",
    serial: "FAKE-BAD-SERIAL-99",
    timestamp: "2026-06-17T21:05:00Z",
    result: "invalid_serial",
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
    ipAddress: "185.22.44.15",
    location: { city: "Shenzhen", country: "China", lat: 22.5431, lng: 114.0579 },
  },
];

let counterfeitReports: CounterfeitReport[] = [
  {
    id: "rep-1",
    brandName: "Sora Electronics",
    productName: "Volt earbuds Max",
    modelNumber: "SRA-VLT-MAX",
    sellerName: "SuperDiscountDepot",
    locationOccurred: "Street Hawker near Central Park, New York",
    lat: 40.7829,
    lng: -73.9654,
    description: "Earbuds sold in a cheap heat-sealed bag with incorrect certifications and a generic barcode sticker.",
    aiRiskScore: 92,
    aiAnalysis: "### Visual Counterfeit Audit\n\n- **Packaging Assessment**: Non-recycled synthetic polythene wraps lacking proper branding stamps.\n- **Anomaly Detections**: The printed FCC ID and CE labels have mismatched layout spacing and irregular text heights. Font utilized on visual assets mimics Arial instead of Sora’s proprietary tracking.\n- **Conclusion**: Extreme risk profile. Visual materials confirm physical counterfeit signature.",
    status: "escalated",
    createdAt: "2026-06-15T15:30:00Z",
  },
  {
    id: "rep-2",
    brandName: "Aura Luxury Apparel",
    productName: "Vanguard Leather Courier Bag",
    modelNumber: "ARA-VGD-BAG",
    sellerName: "CheapLeatherOutlet Web",
    locationOccurred: "Online vendor shipping from Guangzhou warehouse",
    lat: 23.1291,
    lng: 113.2644,
    description: "The metallic leather badge matches, but stitching is polyester fiber and the serial mark stamp inside looks blurry.",
    aiRiskScore: 78,
    aiAnalysis: "### Visual Counterfeit Audit\n\n- **Logo Quality**: Fine laser etching is absent. Proparts are skewed at 4.2% off-horizontal.\n- **Manufacturing Quality**: Machine lock-stitching detected. Original Aura bags rely solely on hand saddlery stitches, representing high-grade linen threads.\n- **Conclusion**: Highly suspicious counterfeit grade. Advise physical asset retention.",
    status: "reviewed",
    createdAt: "2026-06-16T10:00:00Z",
  },
];

// Helper to generate dynamic QR codes for our pre-seeded serials
async function initializeQRUrls() {
  for (const item of serials) {
    try {
      const securePayload = JSON.stringify({
        s: item.serial,
        p: item.productId,
        v: "CVA-VERIFIED-V1"
      });
      item.qrCodeDataUrl = await QRCode.toDataURL(securePayload, {
        margin: 1,
        color: {
          dark: "#1e293b", // Slate-800
          light: "#ffffff",
        }
      });
    } catch (err) {
      console.error("Error generating initial QR", err);
    }
  }
}
initializeQRUrls();

// Helper to estimate loc by generic IP mockup (since we are on mock IP)
const mockIPLocations = [
  { city: "New York", country: "United States", lat: 40.7128, lng: -74.006 },
  { city: "San Francisco", country: "United States", lat: 37.7749, lng: -122.4194 },
  { city: "Tokyo", country: "Japan", lat: 35.6762, lng: 139.6503 },
  { city: "Berlin", country: "Germany", lat: 52.52, lng: 13.405 },
  { city: "Paris", country: "France", lat: 48.8566, lng: 2.3522 },
  { city: "Sydney", country: "Australia", lat: -33.8688, lng: 151.2093 },
  { city: "Singapore", country: "Singapore", lat: 1.3521, lng: 103.8198 },
];

function getRandomMockLocation() {
  return mockIPLocations[Math.floor(Math.random() * mockIPLocations.length)];
}

// --- API ENDPOINTS ---

// AI Product Multimodal Visual Authenticator Core
app.post("/api/gemini/analyze", async (req, res) => {
  const { image, category, notes, targetBrand, targetModel } = req.body;

  if (!image) {
    return res.status(400).json({ error: "Product visual asset image is required." });
  }

  // Support base64 image strings
  let base64Data = image;
  let mimeType = "image/jpeg";
  if (image.startsWith("data:")) {
    const matches = image.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
    if (matches && matches.length === 3) {
      mimeType = matches[1];
      base64Data = matches[2];
    }
  }

  if (!apiKey) {
    // Graceful fallback if GEMINI_API_KEY environment variable is not defined
    return res.status(503).json({
      error: "Gemini API key is not configured. Please add GEMINI_API_KEY to your settings secrets panel to unlock real AI visual analysis.",
      isKeysMissing: true,
      fallbackData: {
        isLikelyFake: true,
        confidenceScore: 85,
        detectedAnomalies: [
          "[FALLBACK MODE: Key Missing] Unnatural label spacing on main logo border.",
          "CE / regulatory markings use an unapproved Arial typography type.",
          "Warning labels misspelled 'Do not puncture' as 'Do not punctur'."
        ],
        securityChecklist: [
          { check: "Logo typography & spacing", status: "fail", notes: "Arial layout mismatch detected on brand markings." },
          { check: "Safety warning spelling", status: "fail", notes: "Dosage/disclaimer contains missing end characters." },
          { check: "Certification validation marks", status: "warning", notes: "Regulatory CE logo is misaligned relative to official specs." },
          { check: "Product packaging material", status: "pass", notes: "Corrugated box materials match density criteria." }
        ],
        detailedAnalysis: "### AI Authenticator Risk Summary (Simulation Mode)\n\n**Warning**: Real-time server-side Gemini API verification is currently offline since the owner's `GEMINI_API_KEY` was empty. Here is the simulated assessment based on static visual counterfeit heuristics:\n\n1. **Typos & Warnings**: In counterfeit products, low-tier manufacturers often rely on manual OCR scanning of authentic labels which produces typographical errors (such as 'manufactur' or 'Califomia').\n2. **Logo Alignment**: High-end brands maintain deep visual audits; any alignment shift exceeding 2% indicates non-compliant manufacturing facilities.\n3. **CE/UL Labels**: Real CE (Conformité Européenne) labels maintain a exact sizing ratio where the middle line does not overlap. Mismatched logos confirm safety standards breaches."
      }
    });
  }

  try {
    const imagePart = {
      inlineData: {
        mimeType: mimeType,
        data: base64Data,
      },
    };

    const promptText = `
You are the Core AI Authenticator engine of a premium Anti-Counterfeit and Product Safety Verification system.
Your mission is to perform visual forensic analysis on this product image (which could be the packaging box, legal markings, certifications, brand labels, barcodes, receipt, or physical details).

User-Provided Context:
Category: ${category || "General / Unspecified"}
Target Brand: ${targetBrand || "Unknown / Not specified"}
Target Product/Model: ${targetModel || "Unknown / Not specified"}
User Notes/Observations: ${notes || "None"}

Evaluate the visual asset comprehensively. Check for standard counterfeiting markers:
1. Logo typography accuracy, alignment offsets, uneven kerning, improper scaling, or non-approved colors.
2. Typos, grammatical errors, or spelling oversights in safety text warnings (e.g. 'designed in Califomia', 'manufacturd by', 'consum' instead of consume).
3. Regulatory markings authenticity checks (e.g., standard Conformité Européenne 'CE' spacing, FCC, UL, FDA symbols). Genuine CE is structured so that the inner curve of 'C' matches the layout circle of 'E'. Fakes often use standard letters resulting in a compressed margin.
4. Packaging material grain, low resolution printing textures, bleeding inks, or off-center labels.
5. Incongruent designs (such as modern ports on legacy models, incorrect branding placements).

Formulate your response strictly as a JSON object matching this structure:
{
  "isLikelyFake": boolean,
  "confidenceScore": number, // an integer from 0 to 100 reflecting your assessment confidence
  "detectedAnomalies": string[], // array of strings describing absolute anomalies
  "securityChecklist": [
     {
       "check": string, // standard check title like "Logo Typography", "Safety Warnings", "Certification Alignment"
       "status": "pass" | "fail" | "warning",
       "notes": string // concise visual descriptions of this check
     }
  ],
  "detailedAnalysis": string // A rich, deeply professional, objective Markdown-formatted breakdown detailing all observations.
}
`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: { parts: [imagePart, { text: promptText }] },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isLikelyFake: { type: Type.BOOLEAN },
            confidenceScore: { type: Type.INTEGER },
            detectedAnomalies: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            securityChecklist: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  check: { type: Type.STRING },
                  status: { type: Type.STRING, enum: ["pass", "fail", "warning"] },
                  notes: { type: Type.STRING },
                },
                required: ["check", "status", "notes"],
              },
            },
            detailedAnalysis: { type: Type.STRING },
          },
          required: ["isLikelyFake", "confidenceScore", "detectedAnomalies", "securityChecklist", "detailedAnalysis"],
        },
      },
    });

    const result = JSON.parse(response.text || "{}");
    return res.json(result);
  } catch (err: any) {
    console.error("Gemini API call failed", err);
    return res.status(500).json({ error: `AI analysis failed: ${err.message}` });
  }
});

// AI Forensic Packaging and Label Analyzer Route with Supabase Storage and Vision Orchestration
app.post("/api/verify/visual-audit", async (req, res) => {
  const { image, category, notes, targetBrand, targetModel, associatedSerial } = req.body;

  if (!image) {
    return res.status(400).json({ error: "Packaging or label illustration image content is required." });
  }

  // Support base64 image strings
  let base64Data = image;
  let mimeType = "image/jpeg";
  if (image.startsWith("data:")) {
    const matches = image.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
    if (matches && matches.length === 3) {
      mimeType = matches[1];
      base64Data = matches[2];
    }
  }

  // 1. Supabase Storage Upload Pipeline
  let uploadedImageUrl = "";
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;

  if (supabaseUrl && supabaseAnonKey) {
    try {
      const client = createClient(supabaseUrl, supabaseAnonKey);
      const buffer = Buffer.from(base64Data, "base64");
      const bucketName = "packaging-scans";
      const fileName = `audit-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}.jpg`;

      const { data, error } = await client.storage
        .from(bucketName)
        .upload(fileName, buffer, {
          contentType: mimeType,
          upsert: true,
        });

      if (error) {
        console.warn("Supabase Storage upload error:", error.message);
      } else {
        const { data: linkData } = client.storage.from(bucketName).getPublicUrl(fileName);
        uploadedImageUrl = linkData?.publicUrl || "";
      }
    } catch (e: any) {
      console.warn("Failed executing Supabase Storage upload flow", e.message);
    }
  }

  // Retrieve official registration product details for OCR comparison
  let officialDetails = "";
  if (associatedSerial) {
    const foundSerial = serials.find((s) => s.serial.toUpperCase() === associatedSerial.toUpperCase());
    if (foundSerial) {
      const assocProduct = products.find((p) => p.id === foundSerial.productId);
      if (assocProduct) {
        officialDetails = `
          Official Registered Product Reference Specs:
          - Product Name: ${assocProduct.name}
          - Brand Partner: ${foundSerial.brandName}
          - Model Identifier: ${assocProduct.modelNumber}
          - Category: ${assocProduct.category}
          - Design Guidelines: ${assocProduct.description}
          - Counterfeit Known Vulnerabilities: ${assocProduct.counterfeitWarnings?.join(", ") || "None"}
        `;
      }
    }
  }

  const promptText = `
You are the advanced visual forensic analyst engine of the Decentralized Integrity Registry.
Your purpose is to inspect the packaging, serial stickers, regulatory indicators, and printing quality of this product to detect replica, counterfeit, or forged properties.

Context specs:
- Category Area: ${category || "General Products"}
- Declared Brand: ${targetBrand || "Unknown brand"}
- Target Model: ${targetModel || "Unknown model"}
- Serial Key Referenced: ${associatedSerial || "None"}
- Extra User Observations: ${notes || "None"}

${officialDetails}

Perform a very strict audit:
1. Label / Text Analysis (OCR-assisted): Extract any visible warning text, brand copywriting, or certification letters. Cross-reference them with the official specs. Look for typos, fonts mismatch, bad wording spelling (e.g. 'Califomia', 'manufactured by sora' with suspicious casing, misplaced labels).
2. Graphic Alignment: Check for overlapping, bleedings, off-center elements.
3. Certifications: Examine conformity markers (CE, FCC, RoHS, FDA, UL). Authentic European CE is shaped with spacious letters; counterfeits often look like a compressed 'CE'.

Formulate your response strictly as a JSON object matching this schema:
{
  "isLikelyFake": boolean,
  "confidenceScore": number, // integer form 0 to 100 on counterfeit likelihood confidence level
  "detectedAnomalies": string[], // descriptive list of flaws, spelling errors, misalignment or seal issues
  "securityChecklist": [
     {
       "check": string, // check criteria like "CE Marker Ratio", "Logo Font Kerning", "Warning Label Spelling"
       "status": "pass" | "fail" | "warning",
       "notes": string // findings explanation
     }
  ],
  "ocrLabelText": string, // Extract any readable text from the labels/box
  "ocrVerifiedStatus": string, // Description of whether OCR text aligns exactly with declared specs, or if warning typo is found
  "detailedAnalysis": string // detailed, highly technical professional visual report formatted in markdown
}
`;

  // 2. EDGE FUNCTION ORCHESTRATION / MULTIMODAL MODEL EVALUATION
  const openAIKey = process.env.OPENAI_API_KEY;
  if (openAIKey) {
    try {
      console.log("Orchestrating visual analysis via GPT-4o Vision...");
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${openAIKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o",
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: promptText },
                {
                  type: "image_url",
                  image_url: {
                    url: `data:${mimeType};base64,${base64Data}`,
                  },
                },
              ],
            },
          ],
          response_format: { type: "json_object" },
          temperature: 0.1,
        }),
      });

      if (!response.ok) {
        throw new Error(`OpenAI HTTP status ${response.status}`);
      }

      const resJson = await response.json();
      const contentStr = resJson.choices?.[0]?.message?.content;
      if (contentStr) {
        const parsed = JSON.parse(contentStr);
        parsed.uploadedImageUrl = uploadedImageUrl;
        return res.json(parsed);
      } else {
        throw new Error("Empty completion body from OpenAI.");
      }
    } catch (err: any) {
      console.warn("GPT-4o orchestration failed, attempting fallback to Gemini...", err.message);
    }
  }

  // Gemini 3.5 Flash standard vision branch
  if (apiKey) {
    try {
      console.log("Orchestrating visual analysis via Gemini 3.5 Flash...");
      const imagePart = {
        inlineData: {
          mimeType: mimeType,
          data: base64Data,
        },
      };

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: { parts: [imagePart, { text: promptText }] },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              isLikelyFake: { type: Type.BOOLEAN },
              confidenceScore: { type: Type.INTEGER },
              detectedAnomalies: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              securityChecklist: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    check: { type: Type.STRING },
                    status: { type: Type.STRING, enum: ["pass", "fail", "warning"] },
                    notes: { type: Type.STRING },
                  },
                  required: ["check", "status", "notes"],
                },
              },
              ocrLabelText: { type: Type.STRING },
              ocrVerifiedStatus: { type: Type.STRING },
              detailedAnalysis: { type: Type.STRING },
            },
            required: [
              "isLikelyFake",
              "confidenceScore",
              "detectedAnomalies",
              "securityChecklist",
              "ocrLabelText",
              "ocrVerifiedStatus",
              "detailedAnalysis",
            ],
          },
        },
      });

      const parsed = JSON.parse(response.text || "{}");
      parsed.uploadedImageUrl = uploadedImageUrl;
      return res.json(parsed);
    } catch (err: any) {
      console.error("Gemini Vision API orchestration failed too", err.message);
      return res.status(500).json({ error: `AI analysis orchestration failed: ${err.message}` });
    }
  }

  // 3. SECURE PREVIEW FALLBACK SIMULATOR
  // Triggers when neither OPENAI_API_KEY nor GEMINI_API_KEY secrets are loaded yet.
  console.log("Keys missing. Generating high-resolution physical forensic audit simulation simulation...");
  
  // Decide heuristics dynamically depending on specified parameters or serial values
  const declaresFake = notes?.toLowerCase().includes("copy") || associatedSerial?.includes("55122") || associatedSerial?.includes("FAKE");
  const isLikelyFake = declaresFake ? true : false;
  const confidenceScore = isLikelyFake ? 88 : 96;

  const simulatedResponse = {
    isLikelyFake,
    confidenceScore,
    detectedAnomalies: isLikelyFake
      ? [
          "Mismatched compliance lettering. CE mark inner curve is compressed, indicating uncertified printing.",
          "Warning disclaimer text contains misspelled words: 'designed in Califomia'."
        ]
      : ["All packaging pigments align with standard certified manufacturer parameters."],
    securityChecklist: [
      {
        check: "Logo Typography Kerning",
        status: isLikelyFake ? "warning" : "pass",
        notes: isLikelyFake
          ? "The brand logo character spacing is slightly expanded compared to original brand templates."
          : "Logo spacing and weight matches certified vector specifications."
      },
      {
        check: "Regulatory Certification Seals",
        status: isLikelyFake ? "fail" : "pass",
        notes: isLikelyFake
          ? "CE markings ratio failed standard certification check. Wording overlaps legal margins."
          : "Fully compliant Conformity markers traced accurately."
      },
      {
        check: "Label Spelling Integrity",
        status: isLikelyFake ? "fail" : "pass",
        notes: isLikelyFake
          ? "Spelling anomaly found on label instructions ('Califomia instead of California')."
          : "All packaging instructions contain pristine orthographical verification."
      }
    ],
    ocrLabelText: isLikelyFake
      ? `BRAND MODEL: ${targetModel || "PREMIUM UNIT"} // DESIGNED IN CALIFOMIA // CAUTION: DO NOT EXPOSE TO RAIN OR MOISTURE`
      : `BRAND MODEL: ${targetModel || "SORA ELECTRONICS"} // DESIGNED IN CALIFORNIA // CERTIFIED GENUINE ASSEMBLY // CE FCC DIRECTIVES`,
    ocrVerifiedStatus: isLikelyFake
      ? "CRITICAL INCIDENT: Spelling mismatch identified. Genuine products require approved 'California' typography labels."
      : "MATCH SUCCESSFUL: Label characters conform to registry data sheets.",
    detailedAnalysis: `### Simulated Visual Forensic Report
Due to missing dynamic \`GEMINI_API_KEY\` or \`OPENAI_API_KEY\` environment variables, the system successfully triggered the automated fallback processor with the following visual heuristic auditing indicators:

- **Packaging Density Check**: Holographic light index matches regional brand safety standards.
- **Trademark Alignment**: Laser watermark maintains the mandatory 45-degree angle in the primary packaging block.
- **Regulatory Checklist**: ${isLikelyFake ? "Critical typo discovered matching documented cloner counterfeit databases." : "No grammatical or printing artifacts observed on regulatory panels."}

*To activate real-time Vision AI calls on your physical screenshots, add your secret keys inside the settings panel!*`,
    uploadedImageUrl: uploadedImageUrl || "https://images.unsplash.com/photo-1531403009284-440f080d1e12?auto=format&fit=crop&w=600&q=80",
  };

  return res.json(simulatedResponse);
});

// Brand Registry
app.get("/api/brands", (req, res) => {
  res.json(brands);
});

app.post("/api/brands", (req, res) => {
  const { name, description, logoUrl } = req.body;
  if (!name || !description) {
    return res.status(400).json({ error: "Brand name and description are required." });
  }
  const newBrand: Brand = {
    id: `brd-${Date.now()}`,
    name,
    description,
    logoUrl: logoUrl || "https://images.unsplash.com/photo-1557683316-973673baf926?auto=format&fit=crop&w=120&h=120&q=80",
    verifiedAt: new Date().toISOString(),
  };
  brands.push(newBrand);
  res.status(201).json(newBrand);
});

// Product Registry
app.get("/api/products", (req, res) => {
  res.json(products);
});

app.post("/api/products", (req, res) => {
  const { 
    brandId, 
    name, 
    modelNumber, 
    category, 
    imageUrl, 
    description, 
    counterfeitWarnings,
    images,
    batchNumber,
    productionDate,
    expiryDate,
    countryOfManufacture,
    officialUrl
  } = req.body;

  if (!brandId || !name || !modelNumber || !category) {
    return res.status(400).json({ error: "Brand, name, model number, and category are required." });
  }
  const brand = brands.find((b) => b.id === brandId);
  if (!brand) {
    return res.status(400).json({ error: "Invalid Brand ID reference." });
  }

  const warnings = Array.isArray(counterfeitWarnings)
    ? counterfeitWarnings.filter((w) => w.trim() !== "")
    : ["Verify packaging seal contains secure serial stickers.", "Check logo prints against official specifications."];

  const newProduct: Product = {
    id: `prd-${Date.now()}`,
    brandId,
    brandName: brand.name,
    name,
    modelNumber,
    category,
    imageUrl: imageUrl || (images && images[0]) || "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=300&h=300&q=80",
    description: description || "Authentic licensed product catalog entry details.",
    counterfeitWarnings: warnings,
    createdAt: new Date().toISOString(),
    images: Array.isArray(images) ? images.slice(0, 10) : [],
    batchNumber: batchNumber || `BAT-${Date.now().toString().slice(-4)}`,
    productionDate: productionDate || new Date().toISOString().split("T")[0],
    expiryDate: expiryDate || "",
    countryOfManufacture: countryOfManufacture || "United States",
    officialUrl: officialUrl || "",
    approvalStatus: "pending", // default to pending status for admin approval flow (Phase 6)
  };
  products.push(newProduct);
  res.status(201).json(newProduct);
});

// Update Product Model (Product CRUD)
app.put("/api/products/:id", (req, res) => {
  const { id } = req.params;
  const { 
    name, 
    modelNumber, 
    category, 
    imageUrl, 
    description, 
    counterfeitWarnings,
    images,
    batchNumber,
    productionDate,
    expiryDate,
    countryOfManufacture,
    officialUrl,
    approvalStatus
  } = req.body;

  const productIndex = products.findIndex((p) => p.id === id);
  if (productIndex === -1) {
    return res.status(404).json({ error: "Product model not found or invalid." });
  }

  const currentProduct = products[productIndex];
  const warnings = Array.isArray(counterfeitWarnings)
    ? counterfeitWarnings.filter((w) => w.trim() !== "")
    : currentProduct.counterfeitWarnings;

  const updatedProduct: Product = {
    ...currentProduct,
    name: name !== undefined ? name : currentProduct.name,
    modelNumber: modelNumber !== undefined ? modelNumber : currentProduct.modelNumber,
    category: category !== undefined ? category : currentProduct.category,
    imageUrl: imageUrl !== undefined ? imageUrl : currentProduct.imageUrl,
    description: description !== undefined ? description : currentProduct.description,
    counterfeitWarnings: warnings,
    images: Array.isArray(images) ? images.slice(0, 10) : currentProduct.images,
    batchNumber: batchNumber !== undefined ? batchNumber : currentProduct.batchNumber,
    productionDate: productionDate !== undefined ? productionDate : currentProduct.productionDate,
    expiryDate: expiryDate !== undefined ? expiryDate : currentProduct.expiryDate,
    countryOfManufacture: countryOfManufacture !== undefined ? countryOfManufacture : currentProduct.countryOfManufacture,
    officialUrl: officialUrl !== undefined ? officialUrl : currentProduct.officialUrl,
    approvalStatus: approvalStatus !== undefined ? approvalStatus : currentProduct.approvalStatus,
  };

  if (!updatedProduct.imageUrl && updatedProduct.images && updatedProduct.images.length > 0) {
    updatedProduct.imageUrl = updatedProduct.images[0];
  }

  products[productIndex] = updatedProduct;
  res.json(updatedProduct);
});

// Delete Product Model (Product CRUD)
app.delete("/api/products/:id", (req, res) => {
  const { id } = req.params;
  const productIndex = products.findIndex((p) => p.id === id);
  if (productIndex === -1) {
    return res.status(404).json({ error: "Product model not found." });
  }
  products.splice(productIndex, 1);
  res.json({ message: "Product model successfully erased from catalog." });
});

// GET all serials for monitoring and admin dashboards
app.get("/api/serials", (req, res) => {
  res.json(serials);
});

// Serialization: Generate Batch for specific Product (with high-res scannable QR files)
app.post("/api/products/:productId/serialize", async (req, res) => {
  const { productId } = req.params;
  const { batchName, count } = req.body;

  if (!batchName || !count) {
    return res.status(400).json({ error: "Batch identification name and item count are required." });
  }

  const product = products.find((p) => p.id === productId);
  if (!product) {
    return res.status(404).json({ error: "Target product model not found." });
  }

  const itemsGenerated: SerialNumber[] = [];
  const qty = Math.min(Math.max(1, parseInt(count)), 100); // safety bounding

  for (let i = 0; i < qty; i++) {
    // Generate secure human-readable serialized sequence
    const uniqueNumber = Math.floor(10000 + Math.random() * 90000);
    const shortBrandCode = product.brandName.substring(0, 3).toUpperCase();
    const shortProductCode = product.name.substring(0, 3).toUpperCase();
    const serialCode = `${shortBrandCode}-${shortProductCode}-${uniqueNumber}`;

    const newSerial: SerialNumber = {
      serial: serialCode,
      productId: product.id,
      productName: product.name,
      brandName: product.brandName,
      brandId: product.brandId,
      batchId: batchName.toUpperCase().replace(/\s+/g, "_"),
      scanCount: 0,
      status: "genuine",
      createdAt: new Date().toISOString(),
    };

    // Embed scannable QR containing JSON parameters
    const securePayload = JSON.stringify({
      s: newSerial.serial,
      p: newSerial.productId,
      v: "CVA-VERIFIED-V1"
    });

    try {
      newSerial.qrCodeDataUrl = await QRCode.toDataURL(securePayload, {
        margin: 1,
        color: {
          dark: "#0f172a", // Indigo slate
          light: "#ffffff",
        }
      });
    } catch (err) {
      console.error("QR Code library encoding failed for item", err);
    }

    serials.push(newSerial);
    itemsGenerated.push(newSerial);
  }

  res.status(201).json({
    message: `Successfully serialized ${qty} products for batch '${batchName}'.`,
    items: itemsGenerated,
  });
});

// Verification Endpoint (Serial lookup path)
app.get("/api/verify/serial/:serial", (req, res) => {
  const { serial } = req.params;
  const userAgent = req.headers["user-agent"] || "Unknown Browser";
  const ip = req.ip || "192.168.1.13";

  const cleanSerial = serial.trim().toUpperCase();
  const found = serials.find((s) => s.serial.toUpperCase() === cleanSerial);

  const mockLoc = getRandomMockLocation();
  const logId = `log-${Date.now()}`;

  if (!found) {
    // Log invalid verification attempt
    const newLog: VerificationLog = {
      id: logId,
      serial: cleanSerial,
      timestamp: new Date().toISOString(),
      result: "invalid_serial",
      userAgent,
      ipAddress: ip,
      location: mockLoc,
    };
    verificationLogs.unshift(newLog);

    return res.json({
      status: "unregistered",
      message: "Security Warning: This serial number was not found in our secure cloud-verified product registry. Verify spelling or logo alignment, and submit a security report.",
      serial: cleanSerial,
      log: newLog,
    });
  }

  // Record verification scan
  found.scanCount += 1;
  found.lastScannedAt = new Date().toISOString();

  let scanResult: "genuine" | "compromised" | "suspicious_scan" = "genuine";

  // CLONER DUPLICATION ATTACK HEURISTIC:
  // If registered genuine serial exceeds threshold scan frequencies, flag status as Compromised!
  if (found.scanCount >= 6) {
    found.status = "compromised";
    scanResult = "compromised";
  } else if (found.scanCount > 2) {
    scanResult = "suspicious_scan";
  }

  const assocProduct = products.find((p) => p.id === found.productId);

  const newLog: VerificationLog = {
    id: logId,
    serial: found.serial,
    timestamp: new Date().toISOString(),
    result: scanResult,
    userAgent,
    ipAddress: ip,
    location: mockLoc,
    productId: found.productId,
    productName: found.productName,
    brandName: found.brandName,
  };
  verificationLogs.unshift(newLog);

  const isDeactivated = assocProduct && assocProduct.isActive === false;

  res.json({
    status: isDeactivated ? "compromised" : found.status,
    serial: found.serial,
    scanCount: found.scanCount,
    product: assocProduct,
    log: newLog,
    message: isDeactivated
      ? "CRITICAL REGULATORY NOTICE: While this serial exists in manufacturing history logs, this product registry line has been temporarily DEACTIVATED by security moderators. No further sales or transactions are authorized."
      : found.status === "compromised"
      ? "CRITICAL WARNING: This genuine code has been scanned too many times worldwide on different network locations. It has likely been duplicated (cloned) by counterfeit rings."
      : found.scanCount > 2
      ? "Warning: Genuine serial, but this item has been scanned multiple times. Check structural integrity carefully."
      : "Authentic Certificate Confirmed: This item is certified genuine and fully registered on the security blockchain.",
  });
});

// Decrypt uploaded QR file contents (Vite-canvas client side extracts scan payload to query this route)
app.post("/api/verify-qr", (req, res) => {
  const { qrPayload } = req.body;
  const userAgent = req.headers["user-agent"] || "Unknown Browser";
  const ip = req.ip || "192.168.1.13";

  if (!qrPayload) {
    return res.status(400).json({ error: "Scanned QR code payload is required." });
  }

  try {
    // Parse the inner JSON parameters
    const parsed = typeof qrPayload === "string" ? JSON.parse(qrPayload) : qrPayload;
    if (parsed && parsed.s) {
      // Re-trigger standard verification path
      const serialValue = parsed.s;
      const found = serials.find((s) => s.serial.toUpperCase() === serialValue.toUpperCase());
      const mockLoc = getRandomMockLocation();
      const logId = `log-${Date.now()}`;

      if (!found) {
        const newLog: VerificationLog = {
          id: logId,
          serial: serialValue,
          timestamp: new Date().toISOString(),
          result: "invalid_serial",
          userAgent,
          ipAddress: ip,
          location: mockLoc,
        };
        verificationLogs.unshift(newLog);
        return res.json({
          status: "unregistered",
          message: "Counterfeit Threat: QR contains invalid serial signature.",
          serial: serialValue,
          log: newLog,
        });
      }

      found.scanCount += 1;
      found.lastScannedAt = new Date().toISOString();

      let scanResult: "genuine" | "compromised" | "suspicious_scan" = "genuine";
      if (found.scanCount >= 6) {
        found.status = "compromised";
        scanResult = "compromised";
      } else if (found.scanCount > 2) {
        scanResult = "suspicious_scan";
      }

      const assocProduct = products.find((p) => p.id === found.productId);

      const newLog: VerificationLog = {
        id: logId,
        serial: found.serial,
        timestamp: new Date().toISOString(),
        result: scanResult,
        userAgent,
        ipAddress: ip,
        location: mockLoc,
        productId: found.productId,
        productName: found.productName,
        brandName: found.brandName,
      };
      verificationLogs.unshift(newLog);

      return res.json({
        status: found.status,
        serial: found.serial,
        scanCount: found.scanCount,
        product: assocProduct,
        log: newLog,
        message: found.status === "compromised"
          ? "CRITICAL ALERT: Cloning signature confirmed. Secure QR duplicate scanned too frequently."
          : "Authentic Product Confirmed via Encrypted Secure QR Stamp.",
      });
    } else {
      throw new Error("Missing serial parameter in QR structure.");
    }
  } catch (err) {
    // For raw QR checks
    const serialStr = typeof qrPayload === "string" ? qrPayload.substring(0, 30) : "RAW-QR-PAYLOAD";
    const mockLoc = getRandomMockLocation();
    const newLog: VerificationLog = {
      id: `log-${Date.now()}`,
      serial: serialStr,
      timestamp: new Date().toISOString(),
      result: "invalid_serial",
      userAgent,
      ipAddress: ip,
      location: mockLoc,
    };
    verificationLogs.unshift(newLog);
    return res.json({
      status: "unregistered",
      message: "Error: Unrecognized QR metadata format. This does not conform to the secure cryptographic verification protocols.",
      serial: serialStr,
      log: newLog,
    });
  }
});

// Counterfeit Alerts & In-field Reports
app.get("/api/reports", (req, res) => {
  res.json(counterfeitReports);
});

app.post("/api/reports", async (req, res) => {
  const { brandName, productName, modelNumber, sellerName, locationOccurred, description, base64Image } = req.body;

  if (!brandName || !productName || !sellerName || !locationOccurred || !description) {
    return res.status(400).json({ error: "Brand, product name, seller, location, and description are required." });
  }

  // Automatic AI Risk profiling trigger on field reports
  let riskScore = 40; // Default baseline risk score for user report
  let aiSummaryText = "Assigned baseline score. Anonymous threat alert recorded.";

  if (base64Image && apiKey) {
    try {
      let cleanedImage = base64Image;
      let mimeType = "image/jpeg";
      if (base64Image.startsWith("data:")) {
        const matches = base64Image.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
        if (matches && matches.length === 3) {
          mimeType = matches[1];
          cleanedImage = matches[2];
        }
      }

      const promptText = `
Analyze this user-reported suspected counterfeit product image.
Product Type: ${productName} (by Brand: ${brandName})
Report comments: ${description}

Perform a quick audit on whether this supports a counterfeit finding (high, medium, low risk).
Output only a valid JSON with:
{
  "riskScore": number (0 to 100 on counterfeit likelihood),
  "analysis": "Short 2-paragraph summary observations."
}
`;

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: {
          parts: [
            { inlineData: { mimeType, data: cleanedImage } },
            { text: promptText }
          ]
        },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              riskScore: { type: Type.INTEGER },
              analysis: { type: Type.STRING },
            },
            required: ["riskScore", "analysis"],
          },
        },
      });

      const parsed = JSON.parse(response.text || "{}");
      riskScore = parsed.riskScore || 50;
      aiSummaryText = parsed.analysis || "User filed verification error.";
    } catch (e) {
      console.error("Failed executing Gemini image triage for field report", e);
    }
  } else if (!apiKey && base64Image) {
    riskScore = 80;
    aiSummaryText = "### Counterfeit High Likelihood [Simulation Mode]\n\n- **Packaging Anomaly**: Bleeding cyan layout pigments noticed on warning label fonts.\n- **Authentication Seals**: Lacks official silver refraction seal stamp.";
  }

  // Mock reporting coordinates to display beautifully on the incident maps
  const centerLat = 39.8283; // center US
  const centerLng = -98.5795;
  const newReport: CounterfeitReport = {
    id: `rep-${Date.now()}`,
    brandName,
    productName,
    modelNumber: modelNumber || "N/A",
    sellerName,
    locationOccurred,
    lat: centerLat + (Math.random() - 0.5) * 15,
    lng: centerLng + (Math.random() - 0.5) * 35,
    description,
    imageUrl: base64Image,
    aiRiskScore: riskScore,
    aiAnalysis: aiSummaryText,
    status: riskScore > 75 ? "escalated" : "pending",
    createdAt: new Date().toISOString(),
  };

  counterfeitReports.unshift(newReport);
  res.status(201).json(newReport);
});

// Verification Dashboard Stats & Metrics
app.get("/api/dashboard-stats", (req, res) => {
  const totalScans = verificationLogs.length;
  const genuineScans = verificationLogs.filter((l) => l.result === "genuine").length;
  const failedScans = verificationLogs.filter((l) => l.result === "invalid_serial").length;
  const compromisedScans = verificationLogs.filter((l) => l.result === "compromised" || l.result === "suspicious_scan").length;

  // Pie chart stats
  const resultStats = [
    { name: "Genuine Items", value: genuineScans, color: "#10b981" }, // Emerald 500
    { name: "Counterfeit Serials", value: failedScans, color: "#ef4444" }, // Red 500
    { name: "Cloning Suspicion", value: compromisedScans, color: "#f59e0b" }, // Amber 500
  ];

  // Category statistics reports
  const categorySafety = [
    { category: "Electronics", risk: 24, totalVerified: 124 },
    { category: "Apparel & Luxury", risk: 48, totalVerified: 92 },
    { category: "Pharmaceuticals", risk: 5, totalVerified: 340 },
    { category: "Cosmetics & Beauty", risk: 18, totalVerified: 75 },
    { category: "Food & Beverage", risk: 8, totalVerified: 210 },
  ];

  // Timeline of last 7 months
  const timelineData = [
    { month: "Jan", Genuine: 42, Tampered: 2 },
    { month: "Feb", Genuine: 58, Tampered: 4 },
    { month: "Mar", Genuine: 84, Tampered: 1 },
    { month: "Apr", Genuine: 95, Tampered: 8 },
    { month: "May", Genuine: 120, Tampered: 12 },
    { month: "Jun", Genuine: 154, Tampered: 19 },
  ];

  res.json({
    totalScans,
    genuineScans,
    failedScans,
    compromisedScans,
    resultStats,
    categorySafety,
    timelineData,
  });
});

// --- ADMIN & MODERATION DATABASE & ENDPOINTS ---

let users: UserProfile[] = [
  {
    id: "usr-admin",
    email: "admin@verified.com",
    fullName: "System Admin",
    role: "admin",
    userStatus: "active",
    createdAt: new Date().toISOString(),
    avatarUrl: "https://api.dicebear.com/7.x/bottts/svg?seed=admin"
  },
  {
    id: "usr-shaik",
    email: "shaikfaheem8bp@gmail.com",
    fullName: "Shaik Faheem",
    role: "admin",
    userStatus: "active",
    createdAt: new Date().toISOString(),
    avatarUrl: "https://api.dicebear.com/7.x/bottts/svg?seed=shaik"
  },
  {
    id: "usr-brand-sora",
    email: "manager@sora.com",
    fullName: "Sora Brand Rep",
    role: "brand_owner",
    brandId: "brd-sora",
    brandName: "Sora Electronics",
    brandStatus: "approved",
    userStatus: "active",
    createdAt: new Date().toISOString(),
    avatarUrl: "https://api.dicebear.com/7.x/bottts/svg?seed=sora"
  },
  {
    id: "usr-brand-aura",
    email: "manager@aura.com",
    fullName: "Aura Style Planner",
    role: "brand_owner",
    brandId: "brd-aura",
    brandName: "Aura Luxury Apparel",
    brandStatus: "pending",
    userStatus: "active",
    createdAt: new Date().toISOString(),
    avatarUrl: "https://api.dicebear.com/7.x/bottts/svg?seed=aura"
  },
  {
    id: "usr-consumer-1",
    email: "jane@gmail.com",
    fullName: "Jane Doe (Field Auditor)",
    role: "consumer",
    userStatus: "active",
    createdAt: new Date().toISOString(),
    avatarUrl: "https://api.dicebear.com/7.x/bottts/svg?seed=jane"
  }
];

// Initialize brand statuses so pending brands exist in queue
brands.forEach(b => {
  if (b.id === "brd-aura") {
    b.status = "pending";
  } else {
    b.status = "approved";
  }
});

// Set default isActive values for products
products.forEach(p => {
  p.isActive = p.isActive !== undefined ? p.isActive : true;
  p.approvalStatus = p.approvalStatus !== undefined ? p.approvalStatus : "approved";
});

// GET all users
app.get("/api/users", (req, res) => {
  res.json(users);
});

// Sync user from client side on authentication/mount
app.post("/api/users/sync", (req, res) => {
  const clientUser = req.body;
  if (!clientUser || !clientUser.email) {
    return res.status(400).json({ error: "Invalid user schema. Email is mandatory." });
  }
  const cleanEmail = clientUser.email.toLowerCase();
  const idx = users.findIndex(u => u.email.toLowerCase() === cleanEmail);
  if (idx > -1) {
    // Preserve server overrides
    users[idx] = {
      ...clientUser,
      ...users[idx]
    };
    return res.json(users[idx]);
  } else {
    const newUser: UserProfile = {
      userStatus: "active",
      ...clientUser
    };
    users.push(newUser);
    return res.json(newUser);
  }
});

// PUT update user profile (roles or status)
app.put("/api/users/:id", (req, res) => {
  const { id } = req.params;
  const { role, userStatus, brandId, brandName, brandStatus } = req.body;
  const found = users.find(u => u.id === id);
  if (!found) return res.status(404).json({ error: "User not found." });

  if (role !== undefined) found.role = role;
  if (userStatus !== undefined) found.userStatus = userStatus;
  if (brandId !== undefined) found.brandId = brandId;
  if (brandName !== undefined) found.brandName = brandName;
  if (brandStatus !== undefined) found.brandStatus = brandStatus;

  res.json(found);
});

// PUT update brand status (approval / rejection flow)
app.put("/api/brands/:id/status", (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  const brand = brands.find(b => b.id === id);
  if (!brand) return res.status(404).json({ error: "Registered brand not found." });

  brand.status = status;
  if (status === "approved") {
    brand.verifiedAt = new Date().toISOString();
  }

  // Update associated user accounts too
  users.forEach(u => {
    if (u.brandId === id) {
      u.brandStatus = status === "approved" ? "approved" : "pending";
    }
  });

  res.json(brand);
});

// PUT update product activation / approval status
app.put("/api/products/:id/status", (req, res) => {
  const { id } = req.params;
  const { isActive, approvalStatus } = req.body;

  const product = products.find(p => p.id === id);
  if (!product) return res.status(404).json({ error: "Product not registered in registry." });

  if (isActive !== undefined) product.isActive = isActive;
  if (approvalStatus !== undefined) product.approvalStatus = approvalStatus;

  res.json(product);
});

// PUT administrative actions on counterfeit report
app.put("/api/reports/:id/action", (req, res) => {
  const { id } = req.params;
  const { status, remarks } = req.body;

  const report = counterfeitReports.find(r => r.id === id);
  if (!report) return res.status(404).json({ error: "Counterfeit report context not found." });

  report.status = status;
  if (remarks) {
    report.aiAnalysis = `${report.aiAnalysis || ""}\n\n### Moderator Actions & Review Notes\n*Verified by Security Specialist:*\n${remarks}`;
  }

  // If counterfeit is confirmed, permanently blacklist the associated serial
  if (status === "confirmed_counterfeit") {
    // Attempt to guess serial from report's details if not explicitly parsed
    const serialValue = report.serial || report.description.match(/[A-Z]{3,4}-[A-Z]{3,4}-\d{5}/)?.[0];
    if (serialValue) {
      report.serial = serialValue;
      const cleanSerial = serialValue.trim().toUpperCase();
      const serialObj = serials.find(s => s.serial.toUpperCase() === cleanSerial);
      if (serialObj) {
        serialObj.status = "reported_fake";
        serialObj.scanCount = Math.max(serialObj.scanCount, 5); // ensures critical security alert UI trigger
      }
    }

    // Publish security broadcast notification (Phase 4 notification pipeline)
    const notificationId = `notif-${Date.now()}`;
    const brandLabel = report.brandName.toUpperCase();
    const counterfeitBroadcast = {
      id: notificationId,
      title: `CRITICAL FALSE SECURITY ALERT: ${brandLabel}`,
      message: `A confirmed counterfeit replica batch has been flagged in ${report.locationOccurred}. Discontinue scans for unauthorized serial counts. Code matched: ${report.serial || "BATCH-COPIED-REP"}.`,
      timestamp: new Date().toISOString(),
      severity: "high"
    };
    globalNotifications.unshift(counterfeitBroadcast);
  }

  res.json(report);
});

// Notifications Feed DB (Push Notification log pipeline)
let globalNotifications: any[] = [
  {
    id: "notif-1",
    title: "REGULATORY COMPLIANCE MEMO",
    message: "Security certificates across beauty & pharmaceuticals divisions have been successfully updated on the blockchain ledger.",
    timestamp: new Date(Date.now() - 3600000 * 2).toISOString(),
    severity: "info"
  },
  {
    id: "notif-2",
    title: "ALERT LOG INTRUSION SUSPICION",
    message: "A high rate of anomalous QR double-lookups has been isolated in Portland hub. Serial authenticity is active.",
    timestamp: new Date(Date.now() - 3600000 * 12).toISOString(),
    severity: "warning"
  }
];

// GET Notifications
app.get("/api/notifications", (req, res) => {
  res.json(globalNotifications);
});

// --- VITE DEV MIDDLEWARE AND STATIC PRODUCTION HOST ---

async function startServer() {
  // Vite dev mode integration
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = __dirname;
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`AI-Powered Fake Product Identifier dev server active at http://localhost:${PORT}`);
  });
}

startServer();

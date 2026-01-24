/**
 * Service to interact with Google Gemini API for image analysis.
 * Now supports dynamic model discovery to avoid "Model Not Found" errors.
 */

const BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";

/**
 * Fetches available models from Google Gemini API.
 * Filter for models that support 'generateContent'.
 * @param {string} apiKey 
 * @returns {Promise<Array<{name: string, displayName: string}>>}
 */
export async function getAvailableModels(apiKey) {
    if (!apiKey) return [];
    try {
        const res = await fetch(`${BASE_URL}?key=${apiKey}`);
        if (!res.ok) return [];
        const data = await res.json();

        return (data.models || [])
            .filter(m =>
                m.supportedGenerationMethods?.includes("generateContent") &&
                m.name.includes("gemini") && // Only Gemini models
                !m.name.includes("gemma") && // No Gemma (Text only)
                !m.name.includes("1.0-pro") // 1.0 Pro is text-only
            )
            .map(m => {
                const name = m.name.replace("models/", "");
                let displayName = name.replace("gemini-", "");

                // Aggressive shortening
                displayName = displayName
                    .replace("flash", "Flash")
                    .replace("pro", "Pro")
                    .replace("latest", "")
                    .replace("experimental", "Exp")
                    .replace("preview", "Pre")
                    .replace("google", "")
                    .replace(/-001|-002|-latest/g, "")
                    .replace(/(\d{4}-\d{2}-\d{2})/g, "") // Remove dates like 2024-09-00
                    .replace(/-lite|-8b/g, "")
                    .replace(/-it/g, "")
                    .trim();

                // Friendly Icons & Short Names
                if (name.includes("1.5-flash")) displayName = `🏆 1.5 Flash`;
                else if (name.includes("2.0-flash")) displayName = `⚡ 2.0 Flash`;
                else if (name.includes("1.5-pro")) displayName = `🧠 1.5 Pro`;
                else if (name.includes("gemma")) displayName = `📝 Gemma (Text)`;

                return { name, displayName };
            })
            .sort((a, b) => {
                const score = (name) => {
                    if (name === "gemini-1.5-flash") return 1000;
                    if (name.includes("1.5-flash")) return 800;
                    if (name.includes("2.0-flash")) return 700;
                    if (name.includes("1.5-pro")) return 600;
                    if (name.includes("gemma")) return -100;
                    return 0;
                };
                return score(b.name) - score(a.name) || b.name.localeCompare(a.name);
            });
    } catch (e) {
        console.warn("Failed to list models", e);
        return [];
    }
}

/**
 * Generates tags for a cake image using Gemini.
 * @param {string} imageUrl - The URL of the image to analyze.
 * @param {string} apiKey - Google API Key.
 * @param {string} model - Model name (default: gemini-1.5-flash).
 * @returns {Promise<string[]>} List of tags.
 */
export async function generateTagsForImage(imageUrl, apiKey, model = "gemini-1.5-flash") {
    if (!apiKey) throw new Error("Missing API Key");
    if (!imageUrl) throw new Error("Missing Image URL");

    // Endpoint construction
    const endpoint = `${BASE_URL}/${model}:generateContent`;

    let base64Image = "";
    try {
        const proxyUrl = `https://images.weserv.nl/?url=${encodeURIComponent(imageUrl.replace(/^https?:\/\//, ""))}&w=512&output=webp&encoding=base64`;
        const resp = await fetch(proxyUrl);
        if (!resp.ok) throw new Error("Failed to fetch image for analysis");
        const text = await resp.text();
        base64Image = text.replace(/^data:image\/[a-z]+;base64,/i, "");
    } catch (e) {
        console.warn("Proxy fetch failed", e);
        throw new Error("Không thể tải ảnh để phân tích. Vui lòng thử ảnh khác.");
    }

    const prompt = `Bạn là một chuyên gia gắn thẻ (tagging) cho bánh kem. Hãy phân tích hình ảnh này.

    ⚠️ QUAN TRỌNG: CHỈ TẬP TRUNG VÀO CHIẾC BÁNH CHÍNH!
    - BỎ QUA hoàn toàn: chữ viết, biển hiệu, đồ vật xung quanh, phông nền, đĩa, bàn, tay người.
    - KHÔNG đọc hay dịch bất kỳ chữ viết nào trong ảnh.
    - Chỉ phân tích: hình dáng bánh, màu sắc bánh, trang trí TRÊN bánh.

    BƯỚC 1: XÁC ĐỊNH BÁNH (Suy nghĩ thầm):
    - Hình dáng: tròn, vuông, 3D (con vật, nhân vật)
    - Màu chủ đạo của bánh (>70% diện tích)
    - Trang trí TRÊN bánh: con vật, nhân vật, hoa, vương miện...

    BƯỚC 2: CHỌN TAG:
    - MÀU SẮC: CHỈ 1 màu chủ đạo của bánh
    - ĐỐI TƯỢNG (chỉ dựa vào trang trí TRÊN bánh):
      + "bé trai": trang trí oto, robot, khủng long, bóng đá, siêu nhân...
      + "bé gái": trang trí công chúa, unicorn, hoa, nơ hồng, búp bê...
      + "tình yêu": có hình trái tim LỚN trên bánh, hình cặp đôi
      + Không rõ -> KHÔNG thêm tag đối tượng
    - PHONG CÁCH: cute, sang trọng, hiện đại, 3D, minimalist...
    - CHI TIẾT: Tên con vật/nhân vật trên bánh (khỉ, gà, bò, Doremon...)

    BLACKLIST (KHÔNG dùng):
    - "bánh", "sinh nhật", "kem", "ngọt", "nến", "mũ", "nơ", "chữ", "yêu", "love"
    - Bất kỳ từ nào đọc từ chữ viết trong ảnh

    OUTPUT (JSON):
    {
        "reasoning": "Bánh 3D hình con bò màu trắng, trang trí cute",
        "tags": ["trắng", "bò", "cute", "3D"]
    }`;



    const body = {
        contents: [{
            parts: [
                { text: prompt },
                {
                    inline_data: {
                        mime_type: "image/webp",
                        data: base64Image
                    }
                }
            ]
        }],
        generationConfig: {
            temperature: 0.4,
            response_mime_type: "application/json"
        }
    };

    try {
        const response = await fetch(`${endpoint}?key=${apiKey}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });

        if (!response.ok) {
            const err = await response.json();
            throw new Error(err?.error?.message || "Gemini API Error");
        }

        const json = await response.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;

        if (!text) return [];

        try {
            const parsed = JSON.parse(text);
            console.log("AI Reason:", parsed.reasoning);

            // Handle both array and string formats
            let rawTags;
            if (Array.isArray(parsed.tags)) {
                rawTags = parsed.tags.map(t => String(t).trim());
            } else {
                rawTags = String(parsed.tags || "").split(",").map(t => t.trim());
            }

            const uniqueTags = [...new Set(rawTags)].filter(t => t && t.length > 1);
            return uniqueTags;
        } catch (e) {
            // Fallback for non-JSON response
            const rawTags = text.replace(/```json|```/g, "").split(",").map(t => t.trim());
            return [...new Set(rawTags)].filter(t => t && t.length > 1);
        }

    } catch (error) {
        console.error("Gemini API Error:", error);
        throw error;
    }
}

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

    const prompt = `Bạn là một chuyên gia thẻ (tagging) cho bánh kem. Hãy phân tích hình ảnh này thật kỹ.

    NHIỆM VỤ: Trả về danh sách các thẻ (tags) chính xác nhất, ngắn gọn, và KHÔNG TRÙNG LẶP.

    BƯỚC 1: QUAN SÁT CHI TIẾT (Suy nghĩ thầm):
    - Nhìn kỹ tên CON VẬT/NHÂN VẬT: Tai tròn 2 bên má (Khỉ), Tai tròn trên đỉnh (Gấu), Tai nhọn (Mèo), Logo xe (Oto).
    - Phụ kiện đặc trưng: Vương miện -> Vương miện/Công chúa.
    - MÀU SẮC CHỦ ĐẠO: Chỉ xét màu nền hoặc màu chiếm diện tích lớn nhất (>70%).

    BƯỚC 2: CHỌN TAG (Đầu ra):
    - MÀU SẮC: CHỈ 1 màu chủ đạo nhất (VD: vàng). Bỏ qua màu chi tiết (trắng, cam, đen...).
    - ĐỐI TƯỢNG: bé trai, bé gái, người yêu, doanh nghiệp...
    - PHONG CÁCH: cute, sang trọng, hiện đại, 3D, vương miện...
    - CHI TIẾT: Tên con vật (khỉ, gà, heo...), đồ vật (oto, bóng đá...).

    LUẬT CẤM (BLACKLIST):
    - KHÔNG dùng: "bánh", "sinh nhật", "kem", "ngọt", "nến", "mũ", "nơ", "chữ".
    - KHÔNG lặp lại từ. KHÔNG cụm từ dài dòng.

    OUTPUT FORMAT (JSON ONLY):
    {
        "reasoning": "Bánh màu vàng chủ đạo, hình con gà cute, dành cho bé trai",
        "tags": "vàng, gà con, bé trai, cute, 3D"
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
            // Deduplicate and clean tags
            const rawTags = parsed.tags.split(",").map(t => t.trim());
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

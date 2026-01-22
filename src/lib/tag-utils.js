/**
 * Normalizes a search token:
 * 1. Lowercase
 * 2. Remove Vietnamese accents (NFD)
 * 3. Replace special chars (like -) with whitespace
 * 4. Split by whitespace to strictly return alphanumeric terms
 */
export function normalizeSearchToken(str) {
    if (!str) return [];
    const s = String(str).toLowerCase();
    // NFD decomposition to separate accents
    const normalized = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");

    // Replace hyphens and other non-alphanumeric chars with space
    // This ensures "hoa-qua" becomes "hoa qua" -> ["hoa", "qua"]
    const clean = normalized.replace(/[^a-z0-9]+/g, " ");

    return clean.split(/\s+/).filter(Boolean);
}

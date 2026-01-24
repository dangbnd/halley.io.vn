// Update handleUpdateTags_ function in your Apps Script
// This version prioritizes ID but falls back to row number if ID is empty

// Handler: Update Tags (theo GID & ID hoặc Row)
function handleUpdateTags_(ss, data) {
    const { id, gid, tags, row } = data;
    const sheet = gid ? ss.getSheets().find(s => s.getSheetId() == gid) : ss.getSheets()[0];
    if (!sheet) throw new Error("Sheet not found");

    const info = detectColumns_(sheet);
    const tagColIdx = getCol_(info.hRaw, CFG.colTagsAliases);
    if (!tagColIdx) throw new Error("Tags column not found");

    const values = sheet.getDataRange().getValues();
    let targetRow = -1;

    // Strategy 1: Find by ID (preferred - stable identifier)
    if (id && info.idCol) {
        for (let i = info.headerRow; i < values.length; i++) {
            if (String(values[i][info.idCol - 1]) == String(id)) {
                targetRow = i + 1;
                break;
            }
        }
    }

    // Strategy 2: Fallback to row number if ID not found or empty
    // Note: row number is less reliable if sheet rows are moved/deleted
    if (targetRow === -1 && row && row > 0) {
        const sheetRow = info.headerRow + row; // row is 1-indexed from data
        if (sheetRow <= sheet.getLastRow()) {
            targetRow = sheetRow;
            Logger.log(`ID "${id}" not found, using row fallback: ${targetRow}`);
        }
    }

    if (targetRow === -1) {
        return jsonResp_({
            ok: false,
            error: `Cannot find row. ID="${id}" not found, row=${row || "undefined"}`
        });
    }

    // Update tags
    sheet.getRange(targetRow, tagColIdx).setValue(tags);
    return jsonResp_({
        ok: true,
        id: id,
        row: targetRow,
        msg: "Tags updated"
    });
}

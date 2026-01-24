import React, { useState, useEffect, useCallback } from "react";
import { generateTagsForImage, getAvailableModels } from "../../services/gemini";
import { clearProductCache } from "../../services/sheets.multi";
import { cdn } from "../../lib/images";

// Local Storage Keys
const LS_API_KEY = "hb_gemini_api_key";
const LS_MODEL = "hb_gemini_model";
const LS_FAVS = "hb_gemini_favs";

export default function AiTaggingTool({ products, onUpdateProduct }) {
    // --- State: Config ---
    const [apiKey, setApiKey] = useState(() => localStorage.getItem(LS_API_KEY) || "");
    // Parse keys: split by newline/comma/space, filter empty, trim
    const apiKeys = React.useMemo(() => {
        return apiKey.split(/[\n, ]+/).map(k => k.trim()).filter(k => k.length > 20);
    }, [apiKey]);
    const keyIndexRef = React.useRef(0);

    const [model, setModel] = useState(() => localStorage.getItem(LS_MODEL) || "");
    const [availableModels, setAvailableModels] = useState([]);
    const [favorites, setFavorites] = useState(() => {
        try { return JSON.parse(localStorage.getItem(LS_FAVS) || "[]"); } catch { return []; }
    });
    const [showFavsOnly, setShowFavsOnly] = useState(false);

    // --- State: Data & UI ---
    const [viewMode, setViewMode] = useState("missing_tags"); // 'all', 'missing_tags'
    const [limit, setLimit] = useState(10);
    const [filterCategory, setFilterCategory] = useState("ALL"); // New filter state
    const [localTagsMap, setLocalTagsMap] = useState({}); // { [id]: "tag1, tag2" }
    const [processing, setProcessing] = useState(new Set()); // IDs being processed
    const [queue, setQueue] = useState([]); // IDs queued for batch processing
    const [isProcessingQueue, setIsProcessingQueue] = useState(false);

    // --- Effects ---
    useEffect(() => { localStorage.setItem(LS_API_KEY, apiKey); }, [apiKey]);
    useEffect(() => { if (model) localStorage.setItem(LS_MODEL, model); }, [model]);
    useEffect(() => { localStorage.setItem(LS_FAVS, JSON.stringify(favorites)); }, [favorites]);

    // Load models
    useEffect(() => {
        if (apiKeys.length === 0) return;
        let active = true;
        // Check only the first key to get model list
        getAvailableModels(apiKeys[0]).then(models => {
            if (!active) return;
            setAvailableModels(models);
            // Auto select logic
            if (models.length > 0 && (!model || !models.some(m => m.name === model))) {
                setModel(models[0].name);
            }
        }).catch(err => console.warn("Failed to load models with first key", err));
        return () => { active = false; };
    }, [apiKeys]);

    // Sync products to local map ONLY INITIALY
    // We do NOT want to overwrite user edits if products re-fetches
    useEffect(() => {
        if (!products) return;
        setLocalTagsMap(prev => {
            const next = { ...prev };
            products.forEach(p => {
                // Only set if not already present (preserve local edits)
                if (next[p._id] === undefined) {
                    next[p._id] = p.tags || "";
                }
            });
            return next;
        });
    }, [products]);

    // --- Queue Processing ---
    const processNextInQueue = React.useCallback(async () => {
        setIsProcessingQueue(true);
        setQueue(prevQueue => {
            const [id, ...rest] = prevQueue;
            const product = products.find(p => p._id === id);

            if (product) {
                // Process in background
                (async () => {
                    await handleAutoTagSingle(product);
                    // Free Tier Limit: ~15 RPM. Set to 6000ms (10 RPM) to be 100% safe.
                    setTimeout(() => setIsProcessingQueue(false), 6000);
                })();
            } else {
                setTimeout(() => setIsProcessingQueue(false), 100);
            }
            return rest;
        });
    }, [products]);

    useEffect(() => {
        if (!isProcessingQueue && queue.length > 0) {
            processNextInQueue();
        }
    }, [queue, isProcessingQueue, processNextInQueue]);


    // --- Logic ---
    const handleTagChange = (id, val) => {
        setLocalTagsMap(prev => ({ ...prev, [id]: val }));
    };

    const handleAutoTagSingle = async (p) => {
        if (apiKeys.length === 0 || !model) {
            alert("Chưa nhập API Key!");
            return;
        }

        setProcessing(prev => new Set(prev).add(p._id));

        let attempts = 0;
        let success = false;
        const maxAttempts = apiKeys.length;

        // Try rotation logic
        while (attempts < maxAttempts && !success) {
            // Get current key
            const currentKey = apiKeys[keyIndexRef.current % apiKeys.length];

            try {
                const imgUrl = Array.isArray(p.images) ? p.images[0] : (p.image || "");
                if (!imgUrl) throw new Error("Sản phẩm không có ảnh");

                const tags = await generateTagsForImage(imgUrl, currentKey, model);
                if (tags && tags.length > 0) {
                    setLocalTagsMap(prev => ({
                        ...prev,
                        [p._id]: tags.join(", ")
                    }));
                    success = true;
                }
            } catch (e) {
                console.error(`Key ending in ...${currentKey.slice(-4)} failed:`, e);
                let msg = e.message;

                // If quota error, rotate and retry
                if (msg.includes("429") || msg.includes("Quota")) {
                    console.warn("Quota exceeded, switching key...");
                    keyIndexRef.current++; // Rotate to next key
                    attempts++;
                } else {
                    // Fatal error (e.g. 400 bad request, image error), do not rotate, just stop
                    if (msg.includes("400") || msg.includes("Valid model")) {
                        alert("❌ Model này không hỗ trợ đọc ảnh! Vui lòng chọn Gemini Free/Flash.");
                    } else {
                        // alert(`Lỗi: ${msg}`); // Suppress alert for retries/batch?
                    }
                    break; // Stop loop
                }
            }
        }

        if (!success && attempts >= maxAttempts) {
            alert("⚠️ Tất cả các Key đều đã hết lượt (Quota)! Vui lòng chờ.");
        }

        setProcessing(prev => {
            const next = new Set(prev);
            next.delete(p._id);
            return next;
        });
    };

    const handleBatchTag = () => {
        if (apiKeys.length === 0) {
            alert("Chưa nhập API Key hợp lệ!");
            return;
        }
        if (!model) {
            alert("Chưa chọn model!");
            return;
        }
        const idsToTag = displayedProducts.filter(p => !processing.has(p._id)).map(p => p._id);
        setQueue(idsToTag);
    };

    // --- Sync Logic ---
    const handleSyncRow = async (p) => {
        const id = p.id || "";  // May be empty if Sheet doesn't have ID column
        const row = p._row;     // Row number in Sheet (always available)
        const gid = p._tab_gid; // Need GID to know which sheet tab
        const tags = localTagsMap[p._id] || p.tags || "";

        if (!gid) {
            alert(`Lỗi: Không tìm thấy Sheet GID cho sản phẩm ${p.name || id}`);
            return;
        }

        try {
            const btn = document.getElementById(`sync-btn-${p._id}`);
            if (btn) btn.innerHTML = "⏳";
            if (btn) btn.disabled = true;

            const res = await fetch("/api/admin/gs", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    op: "update_tags",
                    id: id,
                    row: row,  // Send row number for reliable matching
                    gid: gid,
                    tags: tags
                })
            });

            const json = await res.json();

            // FIX: Check json.ok specifically, not just HTTP status
            if (json.ok === true || json.status === "success") {
                if (btn) btn.innerHTML = "✅";

                // Update parent state immediately so p.tags reflects the synced truth
                if (onUpdateProduct) {
                    onUpdateProduct(p._id, { tags: tags });
                }

                // Clear background cache so next fetch gets fresh data
                clearProductCache();

                setTimeout(() => {
                    if (btn) {
                        btn.innerHTML = "☁️";
                        btn.disabled = false;
                    }
                }, 2000);
            } else {
                // Show actual error from Apps Script
                throw new Error(json.error || json.message || "Sync failed");
            }


        } catch (e) {
            console.error(e);
            alert("Lỗi Sync: " + e.message);
            const btn = document.getElementById(`sync-btn-${p._id}`);
            if (btn) {
                btn.innerHTML = "❌";
                btn.disabled = false;
            }
        }
    };

    const handleSyncBatch = async () => {
        const count = displayedProducts.length;
        if (!confirm(`Bạn có chắc muốn đồng bộ ${count} sản phẩm lên Sheet không?\n\nHành động này sẽ ghi đè cột Tags trên Google Sheet tương ứng.`)) return;

        // Visual feedback for batch button?
        const batchBtn = document.getElementById("batch-sync-btn");
        if (batchBtn) batchBtn.innerHTML = "⏳ Đang đồng bộ...";

        let success = 0;
        for (const p of displayedProducts) {
            // Sequential sync to be safe
            await handleSyncRow(p);
            success++;
        }

        if (batchBtn) batchBtn.innerHTML = "☁️ Sync Tags";
        alert(`Đã hoàn tất đồng bộ!`);
    };

    // --- Filter ---
    const categories = React.useMemo(() => {
        const set = new Set(products.map(p => p.category).filter(Boolean));
        return ["ALL", ...Array.from(set).sort()];
    }, [products]);

    const filtered = (products || []).filter(p => {
        if (filterCategory !== "ALL" && p.category !== filterCategory) return false;
        if (viewMode === "missing_tags") {
            const t = localTagsMap[p._id] || "";
            return t.length < 3;
        }
        return true;
    });

    const displayedProducts = filtered.slice(0, limit);
    const displayedModels = showFavsOnly
        ? availableModels.filter(m => favorites.includes(m.name))
        : availableModels;

    const currentModelName = availableModels.find(m => m.name === model)?.displayName || model;

    // --- Render ---
    return (
        <div className="h-full flex flex-col bg-gray-50 overflow-hidden">
            {/* Top Bar - Fixed by Flex Layout */}
            <div className="shrink-0 p-2 pb-0">
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
                    <div className="flex flex-col lg:flex-row gap-4 justify-between items-center">

                        {/* Left: Title & Stats */}
                        <div className="flex items-center gap-4 w-full lg:w-auto">
                            <div className="p-2 bg-gradient-to-br from-purple-100 to-indigo-50 rounded-lg">
                                <span className="text-2xl">✨</span>
                            </div>
                            <div>
                                <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                                    AI Magic Tags
                                    <span className="text-[10px] bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full border border-gray-200">v2.0 Table</span>
                                </h2>
                                <div className="text-xs text-gray-500 mt-0.5 font-medium">
                                    {displayedProducts.length} / {filtered.length} sản phẩm <span className="text-gray-300 mx-1">|</span> Queue: {queue.length}
                                </div>
                            </div>
                        </div>

                        {/* Right: Controls Group */}
                        <div className="flex flex-wrap items-center justify-end gap-2 w-full lg:w-auto">

                            {/* View Mode */}
                            <div className="flex bg-gray-100/80 p-1 rounded-lg">
                                <button onClick={() => setViewMode("missing_tags")} className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all ${viewMode === 'missing_tags' ? 'bg-white text-purple-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>Thiếu Tag</button>
                                <button onClick={() => setViewMode("all")} className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all ${viewMode === 'all' ? 'bg-white text-purple-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>Tất cả</button>
                            </div>

                            {/* Category Filter */}
                            <select
                                value={filterCategory}
                                onChange={e => setFilterCategory(e.target.value)}
                                className="text-xs font-medium border border-gray-200 rounded-lg px-2 py-1.5 bg-white hover:border-purple-300 focus:ring-2 focus:ring-purple-100 outline-none transition-all cursor-pointer max-w-[150px]"
                            >
                                {categories.map(c => (
                                    <option key={c} value={c}>
                                        {c === "ALL" ? "Tất cả danh mục" : c.split(/[-_]/).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")}
                                    </option>
                                ))}
                            </select>

                            {/* Limit */}
                            <select value={limit} onChange={e => setLimit(Number(e.target.value))} className="text-xs font-medium border border-gray-200 rounded-lg px-2 py-1.5 bg-white hover:border-purple-300 focus:ring-2 focus:ring-purple-100 outline-none transition-all cursor-pointer">
                                <option value={5}>Hiện 5 dòng</option>
                                <option value={10}>Hiện 10 dòng</option>
                                <option value={20}>Hiện 20 dòng</option>
                                <option value={50}>Hiện 50 dòng</option>
                            </select>

                            <div className="w-[1px] h-5 bg-gray-200 mx-1"></div>

                            {/* API Key Manager */}
                            <ApiKeyManager apiKey={apiKey} setApiKey={setApiKey} />

                            {/* Model Selector */}
                            {availableModels.length > 0 ? (
                                <div className="flex items-center gap-1 bg-white border border-gray-200 rounded-lg p-0.5 pl-2">
                                    <select
                                        value={model}
                                        onChange={e => setModel(e.target.value)}
                                        className="text-xs font-medium bg-transparent outline-none max-w-[160px] truncate cursor-pointer py-1"
                                        title={currentModelName}
                                    >
                                        {displayedModels.filter((m, index, self) =>
                                            // Simple dedupe by displayName to clean up UI
                                            index === self.findIndex((t) => (
                                                t.displayName === m.displayName
                                            ))
                                        ).map(m => <option key={m.name} value={m.name}>{m.displayName}</option>)}
                                    </select>
                                    <button
                                        onClick={() => setShowFavsOnly(!showFavsOnly)}
                                        className={`p-1 px-2 rounded hover:bg-yellow-50 transition-colors ${showFavsOnly ? 'text-yellow-500 font-bold' : 'text-gray-300 hover:text-yellow-400'}`}
                                        title={showFavsOnly ? "Đang hiện model yêu thích" : "Hiện tất cả model"}
                                    >
                                        ★
                                    </button>
                                </div>
                            ) : apiKeys.length > 0 ? (
                                <div className="flex items-center gap-1 text-xs text-red-500 bg-red-50 px-2 py-1 rounded border border-red-200">
                                    <span>⚠️</span>
                                    <span>Không tải được model</span>
                                </div>
                            ) : null}
                        </div>
                    </div>

                    {/* Batch Actions Row */}
                    <div className="mt-3 pt-3 border-t border-gray-100 flex justify-between items-center animate-fadeIn">
                        <div className="text-xs text-gray-400 italic flex items-center gap-2">
                            {queue.length > 0 ? (
                                <span className="text-purple-600 font-bold animate-pulse flex items-center gap-1">
                                    <span className="w-2 h-2 bg-purple-600 rounded-full animate-ping"></span>
                                    Đang xử lý {queue.length} ảnh...
                                </span>
                            ) : (
                                <span>Sẵn sàng xử lý.</span>
                            )}
                        </div>

                        <div className="flex gap-2">
                            <button
                                onClick={handleBatchTag}
                                disabled={queue.length > 0 || !apiKey}
                                className="bg-purple-600 hover:bg-purple-700 disabled:bg-gray-300 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow-sm shadow-purple-200 transition-all flex items-center gap-1.5 transform active:scale-95"
                            >
                                <span>🪄</span> Tự động gắn thẻ ({displayedProducts.length})
                            </button>

                            <button
                                onClick={handleSyncBatch}
                                className="bg-white border border-gray-200 hover:border-green-400 hover:text-green-600 text-gray-600 px-3 py-1.5 rounded-lg text-xs font-bold shadow-sm transition-all flex items-center gap-1.5 transform active:scale-95"
                            >
                                <span>☁️</span> Sync Tags
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Table Container - Scrollable */}
            <div className="flex-1 overflow-hidden p-2 pt-0 w-full relative">
                <div className="h-full bg-white rounded-xl shadow-sm border border-gray-200 overflow-y-auto">
                    <table className="w-full text-left border-collapse relative">
                        <thead className="sticky top-0 z-20 shadow-sm bg-gray-50">
                            <tr className="border-b border-gray-200 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                                <th className="p-3 w-[100px] text-center bg-gray-50">Hình ảnh</th>
                                <th className="p-3 w-[250px] bg-gray-50">Sản phẩm</th>
                                <th className="p-3 bg-gray-50">
                                    Tags <span className="font-normal text-gray-400 normal-case ml-1">(Chỉnh sửa trực tiếp)</span>
                                </th>
                                <th className="p-3 w-[80px] text-center bg-gray-50">Sync</th>
                                <th className="p-3 w-[80px] text-center bg-gray-50">AI</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {displayedProducts.map(p => {
                                const img = Array.isArray(p.images) ? p.images[0] : (p.image || "");
                                const isProc = processing.has(p._id);

                                return (
                                    <tr key={p._id} className="hover:bg-gray-50/50 transition-colors">
                                        <td className="p-3">
                                            <div className="w-20 h-20 rounded-lg overflow-hidden bg-gray-100 relative group">
                                                <img src={cdn(img, { w: 100 })} className="w-full h-full object-cover" loading="lazy" />
                                                <a href={img} target="_blank" rel="noreferrer" className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-xs">Phóng to</a>
                                            </div>
                                        </td>
                                        <td className="p-3 align-top">
                                            <div className="font-medium text-gray-900 line-clamp-2" title={p.name}>{p.name}</div>
                                            <div className="text-xs text-gray-400 mt-1 font-mono">{p.id}</div>
                                            <div className="text-[10px] text-gray-400 mt-1 bg-gray-100 inline-block px-1.5 rounded">
                                                {p.category}
                                            </div>
                                        </td>
                                        <td className="p-3 align-top">
                                            <textarea
                                                value={localTagsMap[p._id] !== undefined ? localTagsMap[p._id] : (p.tags || "")}
                                                onChange={(e) => handleTagChange(p._id, e.target.value)}
                                                className="w-full h-20 p-2 text-sm border-gray-200 rounded-lg focus:ring-2 focus:ring-purple-200 focus:border-purple-400 resize-none"
                                                placeholder="Chưa có thẻ..."
                                            />
                                            {isProc && <div className="text-xs text-purple-600 mt-1 animate-pulse">✨ AI đang suy luận...</div>}
                                        </td>
                                        <td className="p-3 text-center align-middle">
                                            <button
                                                id={`sync-btn-${p._id}`}
                                                onClick={() => handleSyncRow(p)}
                                                className="w-8 h-8 rounded-full bg-gray-50 hover:bg-green-50 text-gray-400 hover:text-green-600 flex items-center justify-center transition-all border border-gray-200 hover:border-green-200"
                                                title="Đồng bộ lên Google Sheet"
                                            >
                                                ☁️
                                            </button>
                                        </td>
                                        <td className="p-3 text-center align-middle">
                                            <button onClick={() => handleAutoTagSingle(p)} disabled={isProc} className="p-2 text-gray-400 hover:text-purple-600 rounded-full hover:bg-purple-50 transition-colors" title="Chạy AI lại">
                                                🪄
                                            </button>
                                        </td>
                                    </tr>
                                )
                            })}
                            {displayedProducts.length === 0 && (
                                <tr>
                                    <td colSpan={5} className="p-12 text-center text-gray-400">Không có sản phẩm nào.</td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}

// ApiKeyManager with Multi-Line Support
function ApiKeyManager({ apiKey, setApiKey }) {
    const [isEditing, setIsEditing] = useState(!apiKey);
    const [tempKey, setTempKey] = useState(apiKey);

    // Count active keys
    const activeCount = React.useMemo(() => {
        return apiKey.split(/[\n, ]+/).filter(k => k.trim().length > 20).length;
    }, [apiKey]);

    const handleSave = () => {
        if (tempKey.trim()) {
            setApiKey(tempKey.trim());
            setIsEditing(false);
        }
    };

    if (isEditing) return (
        <div className="flex flex-col gap-1 bg-white p-2 rounded-lg border shadow-lg absolute top-12 right-0 z-50 w-[300px]">
            <div className="text-[10px] text-gray-500 font-medium uppercase">Nhập nhiều Key (xuống dòng):</div>
            <textarea
                value={tempKey}
                onChange={e => setTempKey(e.target.value)}
                placeholder="Key 1&#10;Key 2&#10;Key 3..."
                className="w-full h-24 text-xs outline-none border border-gray-100 bg-gray-50 p-1 rounded resize-none font-mono"
            />
            <div className="flex justify-between items-center mt-1">
                <button onClick={() => setIsEditing(false)} className="text-gray-400 text-xs hover:text-gray-600">Hủy</button>
                <button onClick={handleSave} className="bg-purple-600 text-white px-3 py-1 rounded text-xs font-bold shadow-sm">Lưu Key</button>
            </div>
        </div>
    );
    return (
        <div className="flex items-center gap-2 bg-white px-2 py-1.5 rounded border text-xs cursor-pointer hover:bg-gray-50 relative" onClick={() => setIsEditing(true)}>
            <span className={`w-2 h-2 rounded-full ${activeCount > 0 ? 'bg-green-500' : 'bg-red-500'}`}></span>
            <span className="font-medium text-gray-700">
                {activeCount > 0 ? `${activeCount} Keys` : "Chưa có Key"}
            </span>
        </div>
    );
}

import React, { useMemo, useState } from "react";
import { normalizeTags } from "../../lib/tags";
import { normalizeSearchToken } from "../../lib/tag-utils";

export default function AdminSheetView({ products, searchTerm = "", filterCategory = "ALL" }) {
    const [sortConfig, setSortConfig] = useState({ key: "id", direction: "asc" });

    const handleSort = (key) => {
        let direction = "asc";
        if (sortConfig.key === key && sortConfig.direction === "asc") {
            direction = "desc";
        }
        setSortConfig({ key, direction });
    };

    const rows = useMemo(() => {
        let filtered = [...(products || [])];

        // 1. Filter by Category
        if (filterCategory !== "ALL") {
            filtered = filtered.filter(p => p.category === filterCategory);
        }

        // 2. Filter by Search (ID or Name)
        const q = searchTerm.trim();
        if (q) {
            const tokens = normalizeSearchToken(q);
            if (tokens.length > 0) {
                filtered = filtered.filter(p => {
                    // Simple match: if any token is in ID or Name
                    const nameNorm = normalizeSearchToken(p.name).join(" ");
                    const idNorm = String(p.id || "").toLowerCase();
                    // Allow searching for "true"/"false" active status too
                    const activeNorm = p.active ? "true" : "false";

                    const rowStr = `${idNorm} ${nameNorm} ${activeNorm}`;
                    // Using simple inclusion for now
                    return tokens.every(t => rowStr.includes(t));
                });
            }
        }

        // 3. Sort with natural ordering (3D (2) before 3D (10))
        filtered.sort((a, b) => {
            let valA, valB;

            if (sortConfig.key === "id") {
                // Attempt numeric sort for IDs
                valA = parseInt(a.id, 10);
                valB = parseInt(b.id, 10);
                if (isNaN(valA)) valA = String(a._id || "");
                if (isNaN(valB)) valB = String(b._id || "");

                // Compare numbers or strings
                if (typeof valA === "number" && typeof valB === "number") {
                    return sortConfig.direction === "asc" ? valA - valB : valB - valA;
                }
            } else {
                valA = String(a[sortConfig.key] || "");
                valB = String(b[sortConfig.key] || "");
            }

            // Use localeCompare with numeric option for natural sorting
            const result = String(valA).localeCompare(String(valB), undefined, {
                numeric: true,
                sensitivity: 'base'
            });
            return sortConfig.direction === "asc" ? result : -result;
        });
        return filtered;
    }, [products, sortConfig, searchTerm, filterCategory]);

    const SortIcon = ({ colKey }) => {
        if (sortConfig.key !== colKey) return <span className="text-gray-300 ml-1 text-[10px]">↕</span>;
        return <span className="text-blue-600 ml-1 text-[10px]">{sortConfig.direction === "asc" ? "▲" : "▼"}</span>;
    }

    const Th = ({ label, colKey, width }) => (
        <th
            className={`px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider cursor-pointer select-none hover:bg-gray-50 transition-colors sticky top-0 bg-white z-20 border-b border-gray-200`}
            style={{ width }}
            onClick={() => handleSort(colKey)}
        >
            <div className="flex items-center gap-1">
                {label} <SortIcon colKey={colKey} />
            </div>
        </th>
    );

    return (
        <div className="w-full h-full flex flex-col bg-gray-50 text-xs font-sans rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            {/* Table Container */}
            <div className="flex-1 overflow-auto relative custom-scrollbar">
                <table className="w-full border-collapse min-w-[1000px]" style={{ tableLayout: "fixed" }}>
                    <thead className="sticky top-0 z-30">
                        <tr className="bg-white">
                            <th className="w-12 px-2 py-3 sticky left-0 z-30 bg-white border-b border-gray-200 text-center text-gray-400 font-medium text-[10px]">
                                #
                            </th>
                            <Th label="Thumbnail" colKey="image" width="140px" />
                            <Th label="Product Name" colKey="name" width="220px" />
                            <Th label="Category" colKey="category" width="120px" />
                            <Th label="Status" colKey="active" width="100px" />
                            <Th label="Description" colKey="description" width="300px" />
                            <Th label="Tags" colKey="tags" width="180px" />
                        </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-100">
                        {rows.map((p, i) => {
                            const rowNum = i + 1;
                            const img = p.image || (Array.isArray(p.images) ? p.images[0] : "");
                            const desc = p.desc || p.description;
                            const isActive = p.active;

                            return (
                                <tr key={p._id || i} className="group hover:bg-blue-50/50 transition-colors duration-150">
                                    <td className="sticky left-0 z-10 w-12 px-2 py-4 bg-white group-hover:bg-blue-50/50 text-center text-gray-400 font-mono text-[10px] border-r border-gray-100">
                                        {rowNum}
                                    </td>

                                    {/* Thumbnail */}
                                    <td className="px-4 py-3 align-top">
                                        {img ? (
                                            <div className="w-24 h-24 bg-gray-100 rounded-lg border border-gray-200 overflow-hidden shadow-sm group-hover:shadow-md transition-shadow">
                                                <img src={img} className="w-full h-full object-cover" alt="" loading="lazy" />
                                            </div>
                                        ) : (
                                            <div className="w-24 h-24 bg-gray-50 rounded-lg border border-gray-100 flex items-center justify-center text-gray-300 text-[10px]">
                                                No Image
                                            </div>
                                        )}
                                    </td>

                                    <td className="px-4 py-4 align-top">
                                        <div className="font-semibold text-gray-900 text-sm mb-1">{p.name}</div>
                                        <div className="text-[10px] text-gray-400 font-mono">ID: {p.id}</div>
                                    </td>

                                    <td className="px-4 py-4 align-top">
                                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800 border border-gray-200">
                                            {p.category}
                                        </span>
                                    </td>

                                    <td className="px-4 py-4 align-top">
                                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide border ${isActive
                                            ? "bg-green-50 text-green-700 border-green-200"
                                            : "bg-red-50 text-red-700 border-red-200"
                                            }`}>
                                            <span className={`w-1.5 h-1.5 rounded-full mr-1.5 ${isActive ? "bg-green-500" : "bg-red-500"}`}></span>
                                            {isActive ? "ACTIVE" : "INACTIVE"}
                                        </span>
                                    </td>

                                    <td className="px-4 py-4 align-top text-gray-500 text-xs leading-relaxed max-w-[300px]">
                                        <div className="line-clamp-4">{desc || <span className="text-gray-300 italic">No description</span>}</div>
                                    </td>

                                    <td className="px-4 py-4 align-top text-gray-500">
                                        {p.tags ? (
                                            <div className="flex flex-wrap gap-1">
                                                {normalizeTags(p.tags).map((t, idx) => (
                                                    <span key={idx} className="px-1.5 py-0.5 bg-gray-50 text-gray-500 rounded border border-gray-100 text-[10px]">
                                                        #{t}
                                                    </span>
                                                ))}
                                            </div>
                                        ) : "-"}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
                {rows.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-20 text-gray-400">
                        <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mb-4">
                            <svg className="w-8 h-8 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                            </svg>
                        </div>
                        <p>Không tìm thấy sản phẩm nào khớp với bộ lọc.</p>
                    </div>
                )}
            </div>
        </div>
    );
}

// src/components/Header.jsx
// Minimal Pinterest-like header (search-first)

import React, { useEffect, useMemo, useRef, useState } from "react";

export default function Header({
  brandText = "H",
  searchQuery = "",
  onLogoClick,
  onSearchChange,
  onSearchSubmit,
  isEmbedded = false,
}) {
  const [focused, setFocused] = useState(false);
  const inputRef = useRef(null);

  const q = searchQuery ?? "";
  const canClear = q.trim().length > 0;

  useEffect(() => {
    const onKey = (e) => {
      // Ctrl/Cmd + K focus search (common pattern)
      if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const submit = (e) => {
    e.preventDefault();
    onSearchSubmit?.(q);
    inputRef.current?.blur();
  };

  const rightIcon = useMemo(() => {
    // simple user bubble + chevron (like screenshot)
    return (
      <div className="flex items-center gap-2">
        <div className="h-9 w-9 rounded-full bg-white shadow-sm border border-black/5 grid place-items-center">
          <span className="text-sm font-semibold">Đ</span>
        </div>
        <svg viewBox="0 0 20 20" className="h-4 w-4 text-gray-600" fill="currentColor">
          <path d="M5.5 7.5a1 1 0 0 1 1.4 0L10 10.6l3.1-3.1a1 1 0 1 1 1.4 1.4l-3.8 3.8a1 1 0 0 1-1.4 0L5.5 8.9a1 1 0 0 1 0-1.4Z" />
        </svg>
      </div>
    );
  }, []);

  return (
    // Use `fixed` (not `sticky`) so the header stays visible even when the app
    // opens a detail overlay that scrolls inside its own container.
    <header
      className={[
        "fixed left-0 right-0 z-[60] h-16 bg-[#f5f5f5]/90 backdrop-blur supports-[backdrop-filter]:bg-[#f5f5f5]/70 transition-all",
        isEmbedded ? "top-[56px]" : "top-0", // Shift down if embedded under Admin Nav
      ].join(" ")}
    >
      <div className="max-w-[1600px] mx-auto px-4 h-full">
        <div className="flex items-center gap-3 h-full">
          {/* Brand bubble */}
          <button
            type="button"
            onClick={() => {
              // Delegate to app-level navigation so it works from any page
              // (including the detail overlay).
              onLogoClick?.();
            }}
            className="h-10 w-10 rounded-full bg-white shadow-sm border border-black/5 grid place-items-center shrink-0"
            aria-label="Menu"
          >
            <span className="font-extrabold">{brandText}</span>
          </button>

          {/* Search */}
          <form onSubmit={submit} className="flex-1">
            <div
              className={
                "relative flex items-center rounded-full bg-white border border-black/5 shadow-sm px-3 py-2 " +
                (focused ? "ring-2 ring-black/10" : "")
              }
            >
              <svg viewBox="0 0 20 20" className="h-5 w-5 text-gray-500" fill="currentColor">
                <path
                  fillRule="evenodd"
                  d="M8.5 3a5.5 5.5 0 1 0 3.36 9.86l2.64 2.64a1 1 0 0 0 1.42-1.42l-2.64-2.64A5.5 5.5 0 0 0 8.5 3Zm-3.5 5.5a3.5 3.5 0 1 1 7 0 3.5 3.5 0 0 1-7 0Z"
                  clipRule="evenodd"
                />
              </svg>

              <input
                ref={inputRef}
                value={q}
                onChange={(e) => onSearchChange?.(e.target.value)}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                placeholder="Tìm kiếm"
                className="ml-2 w-full bg-transparent outline-none text-[15px]"
                inputMode="search"
              />

              {canClear && (
                <button
                  type="button"
                  className="ml-2 h-8 w-8 rounded-full hover:bg-black/5 grid place-items-center"
                  onClick={() => onSearchChange?.("")}
                  aria-label="Xoá"
                >
                  <svg viewBox="0 0 20 20" className="h-4 w-4 text-gray-600" fill="currentColor">
                    <path d="M6.3 6.3a1 1 0 0 1 1.4 0L10 8.6l2.3-2.3a1 1 0 1 1 1.4 1.4L11.4 10l2.3 2.3a1 1 0 0 1-1.4 1.4L10 11.4l-2.3 2.3a1 1 0 0 1-1.4-1.4L8.6 10 6.3 7.7a1 1 0 0 1 0-1.4Z" />
                  </svg>
                </button>
              )}
            </div>
          </form>

          {/* Right controls (Hidden per request - customers don't need login) */}
          {/* <button
            type="button"
            className="h-10 px-2 rounded-full hover:bg-black/5 shrink-0"
            aria-label="Tài khoản"
          >
            {rightIcon}
          </button> */}
        </div>
      </div>
    </header>
  );
}

import { useState } from "react";
import { ChevronLeft, ChevronRight, FileImage, Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import { scriptPageImageUrl } from "../api";
import { cn } from "../lib/utils";
import { Button } from "./ui/primitives";

export function PdfPageViewer({
  scriptId,
  pageCount,
  page,
  onPageChange,
  highlightedPages = [],
  title = "Original Answer Script",
  className,
}: {
  scriptId: number;
  pageCount: number;
  page: number;
  onPageChange: (p: number) => void;
  highlightedPages?: number[];
  title?: string;
  className?: string;
}) {
  const [zoom, setZoom] = useState(1);
  const [imgError, setImgError] = useState(false);

  const safeTotal = Math.max(1, pageCount);
  const safePage = Math.min(safeTotal, Math.max(1, page));
  const imgUrl = scriptPageImageUrl(scriptId, safePage);

  return (
    <div className={cn("flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white", className)}>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-3 py-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
          <FileImage className="h-4 w-4 text-indigo-600" />
          <span className="truncate">{title}</span>
          {highlightedPages.includes(safePage) && (
            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10.5px] font-semibold text-indigo-700">
              Active Q
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {/* Page navigation */}
          <div className="flex items-center rounded-lg border border-slate-200 bg-white">
            <button
              onClick={() => {
                setImgError(false);
                onPageChange(Math.max(1, safePage - 1));
              }}
              disabled={safePage <= 1}
              className="p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 text-xs font-medium text-slate-700">
              {safePage} / {safeTotal}
            </span>
            <button
              onClick={() => {
                setImgError(false);
                onPageChange(Math.min(safeTotal, safePage + 1));
              }}
              disabled={safePage >= safeTotal}
              className="p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Zoom controls */}
          <div className="flex items-center rounded-lg border border-slate-200 bg-white">
            <button
              onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
              className="p-1.5 text-slate-600 hover:bg-slate-50"
              aria-label="Zoom out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[42px] text-center text-[11px] font-medium text-slate-600">
              {Math.round(zoom * 100)}%
            </span>
            <button
              onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}
              className="p-1.5 text-slate-600 hover:bg-slate-50"
              aria-label="Zoom in"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setZoom(1)}
              className="border-l border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"
              aria-label="Reset zoom"
              title="Reset zoom"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Quick page pills */}
      {safeTotal > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-100 bg-white px-3 py-1.5">
          {Array.from({ length: safeTotal }, (_, i) => i + 1).map((p) => {
            const isHighlighted = highlightedPages.includes(p);
            const active = p === safePage;
            return (
              <button
                key={p}
                onClick={() => {
                  setImgError(false);
                  onPageChange(p);
                }}
                className={cn(
                  "rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors",
                  active
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : isHighlighted
                      ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                )}
              >
                Page {p}
                {isHighlighted && !active ? " •" : ""}
              </button>
            );
          })}
        </div>
      )}

      {/* Rendered page canvas */}
      <div className="slim-scroll flex-1 overflow-auto bg-slate-100/80 p-3">
        {imgError ? (
          <div className="flex h-full min-h-[260px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center">
            <p className="text-sm font-medium text-slate-700">Unable to load page {safePage}</p>
            <p className="mt-1 text-xs text-slate-500">
              Make sure you are authorized and the file exists on the server.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => setImgError(false)}
            >
              Retry
            </Button>
          </div>
        ) : (
          <div className="mx-auto flex justify-center">
            <img
              key={imgUrl}
              src={imgUrl}
              alt={`Answer script page ${safePage}`}
              onError={() => setImgError(true)}
              style={{ width: `${Math.round(zoom * 100)}%`, maxWidth: "none" }}
              className="rounded-lg border border-slate-200 bg-white shadow-soft transition-all duration-150"
            />
          </div>
        )}
      </div>
    </div>
  );
}

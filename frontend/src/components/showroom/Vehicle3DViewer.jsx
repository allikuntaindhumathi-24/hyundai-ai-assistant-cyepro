import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Box,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

let modelViewerLoadPromise = null;

function ensureModelViewerRegistered() {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.customElements?.get("model-viewer")) {
    return Promise.resolve();
  }
  if (!modelViewerLoadPromise) {
    modelViewerLoadPromise = import("@google/model-viewer");
  }
  return modelViewerLoadPromise;
}

/**
 * Reusable interactive 3D GLB/GLTF vehicle viewer powered by @google/model-viewer.
 * Lazy-loads the web component only when a valid modelPath exists and falls back
 * honestly to a studio image preview when no 3D asset is configured.
 */
export default function Vehicle3DViewer({
  vehicleName,
  modelPath = null,
  fallbackImage,
  categoryBadge = "",
  darkSurface = false,
  className = "h-64 sm:h-80",
  enableAutoRotate = true,
}) {
  const viewerRef = useRef(null);

  const [viewerReady, setViewerReady] = useState(false);
  const [modelLoaded, setModelLoaded] = useState(false);
  const [modelError, setModelError] = useState(false);
  const [autoRotate, setAutoRotate] = useState(enableAutoRotate);

  const hasValidModel = Boolean(modelPath) && !modelError;

  useEffect(() => {
    setModelLoaded(false);
    setModelError(false);

    if (!modelPath) {
      setViewerReady(false);
      return undefined;
    }

    let active = true;
    ensureModelViewerRegistered()
      .then(() => {
        if (active) setViewerReady(true);
      })
      .catch(() => {
        if (active) {
          setModelError(true);
          setViewerReady(false);
        }
      });

    return () => {
      active = false;
    };
  }, [modelPath]);

  useEffect(() => {
    const el = viewerRef.current;
    if (!el || !viewerReady || !hasValidModel) return undefined;

    function handleLoad() {
      setModelLoaded(true);
    }
    function handleError() {
      setModelError(true);
      setModelLoaded(false);
    }

    el.addEventListener("load", handleLoad);
    el.addEventListener("error", handleError);
    return () => {
      el.removeEventListener("load", handleLoad);
      el.removeEventListener("error", handleError);
    };
  }, [viewerReady, hasValidModel, modelPath]);

  function handleZoomIn() {
    viewerRef.current?.zoom?.(1);
  }

  function handleZoomOut() {
    viewerRef.current?.zoom?.(-1);
  }

  function handleResetCamera() {
    const el = viewerRef.current;
    if (!el) return;
    el.cameraOrbit = "auto auto auto";
    el.fieldOfView = "auto";
    el.resetTurntableRotation?.();
  }

  const stageBg = darkSurface
    ? "bg-[#181B23] ring-1 ring-[#262B38]"
    : "bg-[#F3F4F6] border border-[#E5E7EB]";

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl ${stageBg} ${className}`}
      aria-label={`${vehicleName} visual preview`}
    >
      {hasValidModel && viewerReady ? (
        <>
          <model-viewer
            ref={viewerRef}
            src={modelPath}
            alt={`Interactive 3D model of ${vehicleName}`}
            camera-controls
            touch-action="pan-y"
            auto-rotate={autoRotate ? "" : undefined}
            shadow-intensity="1"
            environment-image="neutral"
            exposure="1"
            style={{ width: "100%", height: "100%", display: "block" }}
          />

          {!modelLoaded && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0F1117]/55 text-white backdrop-blur-xs">
              <Loader2 className="h-6 w-6 animate-spin text-[#3B82F6]" />
              <span className="text-xs font-medium">Loading 3D model...</span>
            </div>
          )}

          <div
            className="absolute right-3 bottom-3 left-3 flex flex-wrap items-center justify-between gap-2"
            role="toolbar"
            aria-label="3D model camera controls"
          >
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1117]/85 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-xs">
              <Box className="h-3.5 w-3.5 text-[#3B82F6]" />
              Drag to rotate · Scroll to zoom
            </span>

            <div className="flex items-center gap-1 rounded-xl bg-[#0F1117]/85 p-1 backdrop-blur-xs">
              <button
                type="button"
                onClick={handleZoomIn}
                aria-label="Zoom in 3D view"
                className="rounded-lg p-1.5 text-white hover:bg-white/15"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleZoomOut}
                aria-label="Zoom out 3D view"
                className="rounded-lg p-1.5 text-white hover:bg-white/15"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setAutoRotate((prev) => !prev)}
                aria-label={autoRotate ? "Pause auto rotation" : "Resume auto rotation"}
                className="rounded-lg p-1.5 text-white hover:bg-white/15"
              >
                {autoRotate ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={handleResetCamera}
                aria-label="Reset camera view"
                className="rounded-lg p-1.5 text-white hover:bg-white/15"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="relative h-full w-full">
          {fallbackImage ? (
            <img
              src={fallbackImage}
              alt={`${vehicleName} studio vehicle preview`}
              className="h-full w-full object-cover object-center"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs text-[#6B7280]">
              Vehicle preview unavailable
            </div>
          )}

          {darkSurface && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-linear-to-t from-[#0F1117]/85 via-transparent to-[#0F1117]/25"
            />
          )}

          {categoryBadge && (
            <span className="absolute top-3 left-3 rounded-lg bg-[#0F1117]/85 px-2.5 py-1 text-[11px] font-semibold text-white ring-1 ring-white/15 backdrop-blur-xs">
              {categoryBadge}
            </span>
          )}

          <div className="absolute right-3 bottom-3 left-3 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1117]/80 px-2.5 py-1 text-[11px] font-medium text-[#E5E7EB] ring-1 ring-white/15 backdrop-blur-xs">
              <Box className="h-3 w-3 text-[#FB923C]" />
              {modelError
                ? "3D asset failed · Studio image shown"
                : "3D preview coming soon"}
            </span>

            {modelError && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50/95 px-2.5 py-0.5 text-[10px] font-semibold text-[#C2410C]">
                <AlertCircle className="h-3 w-3" />
                Fallback view
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

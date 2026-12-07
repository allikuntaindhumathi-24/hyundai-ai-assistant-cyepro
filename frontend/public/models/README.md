# Hyundai 3D Vehicle Models (GLB / GLTF)

Place properly licensed Hyundai `.glb` or `.gltf` 3D model assets in this directory (`frontend/public/models/`) and map them in `frontend/src/config/vehicleCatalog.js` under each vehicle's `modelPath` property.

When `modelPath` is `null` or unavailable, `Vehicle3DViewer` displays the vehicle's studio image fallback with a **"3D preview coming soon"** indicator.

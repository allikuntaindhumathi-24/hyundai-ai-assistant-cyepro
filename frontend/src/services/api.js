import axios from "axios";

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL?.trim() || "http://localhost:8000"
).replace(/\/+$/, "");

const TOKEN_STORAGE_KEY = "hyundai_copilot_access_token";

let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function clearStoredToken() {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const statusCode = error?.response?.status;
    const requestUrl = error?.config?.url || "";
    const isAuthAttempt =
      requestUrl.includes("/api/auth/login") ||
      requestUrl.includes("/api/auth/register");

    if (statusCode === 401 && !isAuthAttempt && unauthorizedHandler) {
      unauthorizedHandler();
    }
    return Promise.reject(error);
  }
);

/**
 * Extract a readable error message from an Axios or FastAPI error response.
 */
export function extractApiError(error, fallback = "Something went wrong.") {
  const detail = error?.response?.data?.detail;
  if (typeof detail === "string" && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    return detail
      .map((item) => item?.msg || JSON.stringify(item))
      .join(" ");
  }
  if (error?.message) {
    return error.message;
  }
  return fallback;
}

export async function fetchHealthStatus() {
  const response = await apiClient.get("/health");
  return response.data;
}

export async function registerUser(payload) {
  const response = await apiClient.post("/api/auth/register", payload);
  return response.data;
}

export async function loginUser(payload) {
  const response = await apiClient.post("/api/auth/login", payload);
  return response.data;
}

export async function logoutUser() {
  const response = await apiClient.post("/api/auth/logout");
  return response.data;
}

export async function fetchCurrentUser() {
  const response = await apiClient.get("/api/auth/me");
  return response.data;
}

export async function listDocuments() {
  const response = await apiClient.get("/api/documents");
  return response.data;
}

export async function listCentralDocuments() {
  const response = await apiClient.get("/api/documents/central");
  return response.data;
}

export async function getDocumentStatus(documentId) {
  const response = await apiClient.get(`/api/documents/${documentId}`);
  return response.data;
}

export async function uploadDocument(file, vehicleModel, onUploadProgress) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("vehicle_model", vehicleModel);

  const response = await apiClient.post("/api/documents/upload", formData, {
    headers: {
      "Content-Type": undefined,
    },
    timeout: 60000,
    onUploadProgress,
  });
  return response.data;
}

export async function downloadDocumentBlob(documentId) {
  const response = await apiClient.get(`/api/documents/${documentId}/download`, {
    responseType: "blob",
    timeout: 60000,
  });
  return response.data;
}

export async function deleteDocument(documentId) {
  const response = await apiClient.delete(`/api/documents/${documentId}`);
  return response.data;
}

export async function retryDocumentIngestion(documentId) {
  const response = await apiClient.post(`/api/documents/${documentId}/retry`, null, {
    timeout: 120000,
  });
  return response.data;
}

export async function listChatSessions() {
  const response = await apiClient.get("/api/chat/sessions");
  return response.data;
}

export async function createChatSession(payload = {}) {
  const response = await apiClient.post("/api/chat/sessions", payload);
  return response.data;
}

export async function getChatSession(sessionId) {
  const response = await apiClient.get(`/api/chat/sessions/${sessionId}`);
  return response.data;
}

export async function renameChatSession(sessionId, title) {
  const response = await apiClient.patch(`/api/chat/sessions/${sessionId}`, {
    title,
  });
  return response.data;
}

export async function deleteChatSession(sessionId) {
  const response = await apiClient.delete(`/api/chat/sessions/${sessionId}`);
  return response.data;
}

export async function sendChatMessage({ question, session_id = null, vehicle_model = null }) {
  const response = await apiClient.post(
    "/api/chat",
    { question, session_id, vehicle_model },
    { timeout: 60000 }
  );
  return response.data;
}

export { API_BASE_URL };

import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  BookOpen,
  Bot,
  CarFront,
  Check,
  FileText,
  GitCompareArrows,
  Info,
  Loader2,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightOpen,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Trash2,
  User,
  X,
} from "lucide-react";
import {
  createChatSession,
  deleteChatSession,
  downloadDocumentBlob,
  extractApiError,
  getChatSession,
  listCentralDocuments,
  listChatSessions,
  listDocuments,
  renameChatSession,
  sendChatMessage,
} from "../../services/api";
import { triggerBlobDownload } from "../../utils/formatters";
import ConfirmModal from "../common/ConfirmModal";
import ErrorBanner from "../common/ErrorBanner";
import MarkdownMessage from "./MarkdownMessage";
import SourceInspectorDrawer from "./SourceInspectorDrawer";

const FALLBACK_UNAVAILABLE_TEXT =
  "The information is not available in the current Hyundai knowledge base.";

const SUGGESTED_QUESTIONS = [
  "List the important features of Hyundai Alcazar.",
  "Compare Hyundai Alcazar and Creta.",
  "Compare the available Alcazar variants.",
  "Compare Hyundai i20 and Hyundai Aura.",
  "Which Hyundai vehicle is suitable for a family requiring more seating space?",
  "What are the engine specifications of Hyundai Creta?",
];

function formatFriendlyChatError(err) {
  const status = err?.response?.status;
  const apiMsg = extractApiError(err, "");
  const hasSpecificApiMsg =
    Boolean(apiMsg) && !/^Request failed with status code/i.test(apiMsg);

  if (status === 401) {
    return "Your session has expired. Please sign in again.";
  }
  if (status === 503) {
    return hasSpecificApiMsg
      ? apiMsg
      : "The AI service is not configured yet. Ensure GEMINI_API_KEY is set on the backend.";
  }
  if (status === 502) {
    return hasSpecificApiMsg
      ? apiMsg
      : "The AI service timed out or returned an upstream error. Please try again.";
  }
  if (err?.code === "ECONNABORTED") {
    return "The AI service timed out while waiting for a response. Please try again.";
  }
  if (err?.code === "ERR_NETWORK" || !err?.response) {
    return "Cannot connect to the Hyundai Copilot backend right now. Please verify the API server is running.";
  }
  if (hasSpecificApiMsg) {
    return apiMsg;
  }
  return "Unable to complete the request in AI Studio right now.";
}

function formatShortDate(isoString) {
  if (!isoString) return "";
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function ChatStudioPage({
  launchContext,
  onConsumeLaunchContext,
}) {
  const { sessionId: routeSessionId } = useParams();
  const navigate = useNavigate();

  const messagesEndRef = useRef(null);
  const composerRef = useRef(null);
  const pendingLaunchRef = useRef(null);
  const sendingRef = useRef(false);
  const sessionMessagesCacheRef = useRef(new Map());
  const sessionLoadSeqRef = useRef(0);
  const prevRouteSessionIdRef = useRef(routeSessionId);

  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [creatingSession, setCreatingSession] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(() => Boolean(routeSessionId));

  const [availableModels, setAvailableModels] = useState([]);
  const [documentsById, setDocumentsById] = useState({});
  const [selectedModel, setSelectedModel] = useState("");
  const [activeCitation, setActiveCitation] = useState(null);
  const [downloadingCitation, setDownloadingCitation] = useState(false);

  const [questionInput, setQuestionInput] = useState("");
  const [sending, setSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  // Collapsible side panels
  const [historyOpen, setHistoryOpen] = useState(true);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);

  // Rename & delete states
  const [editingSessionId, setEditingSessionId] = useState(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [confirmDeleteSession, setConfirmDeleteSession] = useState(null);
  const [deletingSession, setDeletingSession] = useState(false);

  // Quick 2-model compare builder
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareA, setCompareA] = useState("Alcazar");
  const [compareB, setCompareB] = useState("Creta");

  const loadSessionsAndModels = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const [sessionData, centralData, privateData] = await Promise.all([
        listChatSessions(),
        listCentralDocuments().catch(() => ({ items: [] })),
        listDocuments().catch(() => ({ items: [] })),
      ]);

      setSessions(Array.isArray(sessionData?.items) ? sessionData.items : []);

      const centralItems = Array.isArray(centralData?.items) ? centralData.items : [];
      const privateItems = Array.isArray(privateData?.items) ? privateData.items : [];
      const allAccessible = [...centralItems, ...privateItems];

      const docMap = {};
      for (const item of allAccessible) {
        if (item?.id) docMap[item.id] = item;
      }
      setDocumentsById(docMap);

      const modelByLower = new Map();
      for (const doc of allAccessible) {
        if (doc.status === "Completed" && doc.vehicle_model) {
          const clean = doc.vehicle_model.trim();
          const key = clean.toLowerCase();
          if (!modelByLower.has(key)) modelByLower.set(key, clean);
        }
      }
      setAvailableModels(Array.from(modelByLower.values()).sort());
    } catch (err) {
      setErrorMessage(
        extractApiError(err, "Unable to load chat history. Connect the backend API to sync sessions.")
      );
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    loadSessionsAndModels();
  }, [loadSessionsAndModels]);

  const loadSessionMessages = useCallback(async (targetId, { forceRefresh = false } = {}) => {
    if (!targetId) return;
    setErrorMessage("");
    setActiveSessionId(targetId);

    if (!forceRefresh && sessionMessagesCacheRef.current.has(targetId)) {
      const cached = sessionMessagesCacheRef.current.get(targetId);
      setMessages(cached.messages);
      setSelectedModel(cached.vehicleModel || "");
      setLoadingMessages(false);
      return;
    }

    const reqSeq = ++sessionLoadSeqRef.current;
    setLoadingMessages(true);
    try {
      const detail = await getChatSession(targetId);
      if (reqSeq !== sessionLoadSeqRef.current) return;
      const loadedMessages = Array.isArray(detail?.messages) ? detail.messages : [];
      const sessionVehicle = detail?.session?.vehicle_model || "";
      sessionMessagesCacheRef.current.set(targetId, {
        messages: loadedMessages,
        vehicleModel: sessionVehicle,
      });
      setMessages(loadedMessages);
      setSelectedModel(sessionVehicle);
    } catch (err) {
      if (reqSeq !== sessionLoadSeqRef.current) return;
      setErrorMessage(formatFriendlyChatError(err));
    } finally {
      if (reqSeq === sessionLoadSeqRef.current) {
        setLoadingMessages(false);
      }
    }
  }, []);

  useEffect(() => {
    const prevRouteId = prevRouteSessionIdRef.current;
    prevRouteSessionIdRef.current = routeSessionId;

    if (routeSessionId) {
      if (routeSessionId !== activeSessionId) {
        loadSessionMessages(routeSessionId);
      }
    } else if (prevRouteId) {
      setActiveSessionId(null);
      setMessages([]);
      setActiveCitation(null);
    }
  }, [routeSessionId, activeSessionId, loadSessionMessages]);

  useEffect(() => {
    if (!launchContext) return;
    pendingLaunchRef.current = launchContext;
    setErrorMessage("");
    setActiveSessionId(null);
    setMessages([]);
    setActiveCitation(null);
    setMobileHistoryOpen(false);
    if (launchContext.prompt) {
      setQuestionInput(launchContext.prompt);
    }
    setTimeout(() => composerRef.current?.focus(), 60);
    onConsumeLaunchContext?.();
  }, [launchContext, onConsumeLaunchContext]);

  useEffect(() => {
    const pending = pendingLaunchRef.current;
    if (!pending || loadingSessions) return;
    if (pending.vehicleModel) {
      const targetLower = pending.vehicleModel.trim().toLowerCase();
      const matched = availableModels.find((m) => m.toLowerCase() === targetLower);
      setSelectedModel(matched || "");
    } else {
      setSelectedModel("");
    }
    pendingLaunchRef.current = null;
  }, [loadingSessions, availableModels]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  function handleSelectSession(sessionId) {
    setMobileHistoryOpen(false);
    setActiveCitation(null);
    if (sessionId === activeSessionId) return;
    navigate(`/studio/${sessionId}`);
  }

  async function handleNewChat() {
    if (creatingSession || sendingRef.current) return;
    setErrorMessage("");
    setMobileHistoryOpen(false);
    setActiveCitation(null);

    if (activeSessionId && messages.length === 0) {
      composerRef.current?.focus();
      return;
    }

    setCreatingSession(true);
    try {
      const created = await createChatSession({
        vehicle_model: selectedModel || null,
      });
      sessionMessagesCacheRef.current.set(created.id, {
        messages: [],
        vehicleModel: created.vehicle_model || "",
      });
      setSessions((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
      setActiveSessionId(created.id);
      setMessages([]);
      navigate(`/studio/${created.id}`);
      setTimeout(() => composerRef.current?.focus(), 60);
    } catch (err) {
      setErrorMessage(formatFriendlyChatError(err));
    } finally {
      setCreatingSession(false);
    }
  }

  function handleOpenCitation(src) {
    setActiveCitation(src);
    setInspectorOpen(true);
  }

  async function handleDownloadCitedDocument(docId, fallbackFilename) {
    if (!docId || downloadingCitation) return;
    setDownloadingCitation(true);
    try {
      const blob = await downloadDocumentBlob(docId);
      triggerBlobDownload(blob, fallbackFilename || "brochure.pdf");
    } catch (err) {
      setErrorMessage(extractApiError(err, "Failed to download cited PDF."));
    } finally {
      setDownloadingCitation(false);
    }
  }

  async function handleSaveRename(event, sessionId) {
    event.stopPropagation();
    const cleaned = editingTitle.trim();
    if (!cleaned) {
      setEditingSessionId(null);
      return;
    }
    try {
      const updated = await renameChatSession(sessionId, cleaned);
      setSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? updated : s))
      );
    } catch (err) {
      setErrorMessage(extractApiError(err, "Failed to rename session."));
    } finally {
      setEditingSessionId(null);
    }
  }

  async function handleConfirmDeleteSession() {
    if (!confirmDeleteSession) return;
    setDeletingSession(true);
    try {
      await deleteChatSession(confirmDeleteSession.id);
      sessionMessagesCacheRef.current.delete(confirmDeleteSession.id);
      setSessions((prev) =>
        prev.filter((item) => item.id !== confirmDeleteSession.id)
      );
      if (activeSessionId === confirmDeleteSession.id) {
        setActiveSessionId(null);
        setMessages([]);
        setActiveCitation(null);
        navigate("/studio");
      }
      setConfirmDeleteSession(null);
    } catch (err) {
      setErrorMessage(formatFriendlyChatError(err));
    } finally {
      setDeletingSession(false);
    }
  }

  async function submitQuestion(textToSend) {
    const trimmed = textToSend.trim();
    if (!trimmed || sendingRef.current) return;

    sendingRef.current = true;
    setErrorMessage("");
    setSending(true);
    setQuestionInput("");

    try {
      const turn = await sendChatMessage({
        question: trimmed,
        session_id: activeSessionId,
        vehicle_model: selectedModel || null,
      });

      const returnedSession = turn.session;
      setActiveSessionId(returnedSession.id);
      setSessions((prev) => {
        const filtered = prev.filter((item) => item.id !== returnedSession.id);
        return [returnedSession, ...filtered];
      });

      setMessages((prev) => {
        const nextMessages = [...prev, turn.user_message, turn.assistant_message];
        sessionMessagesCacheRef.current.set(returnedSession.id, {
          messages: nextMessages,
          vehicleModel: returnedSession.vehicle_model || "",
        });
        return nextMessages;
      });

      if (routeSessionId !== returnedSession.id) {
        navigate(`/studio/${returnedSession.id}`, { replace: true });
      }
    } catch (err) {
      setQuestionInput(trimmed);
      setErrorMessage(formatFriendlyChatError(err));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  function handleFormSubmit(event) {
    event.preventDefault();
    submitQuestion(questionInput);
  }

  function handleKeyDown(event) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submitQuestion(questionInput);
    }
  }

  const activeSessionObj = sessions.find((s) => s.id === activeSessionId);

  const compareChoices =
    availableModels.length >= 2
      ? availableModels
      : ["Alcazar", "Creta", "i20", "Aura", "Venue", "Exter", "Verna"];

  const historyRailContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] p-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <MessageSquare className="h-4 w-4 shrink-0 text-[#2563EB]" />
          <h3 className="truncate font-display text-sm font-bold text-[#111827]">
            Conversations
          </h3>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={handleNewChat}
            disabled={creatingSession || sending}
            className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            {creatingSession ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            New
          </button>
          <button
            type="button"
            onClick={() => {
              setHistoryOpen(false);
              setMobileHistoryOpen(false);
            }}
            aria-label="Collapse conversation history"
            className="rounded-lg p-1.5 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
          >
            <PanelLeftClose className="hidden h-4 w-4 lg:block" />
            <X className="h-4 w-4 lg:hidden" />
          </button>
        </div>
      </div>

      {/* Studio Controls: All Brochures Filter, Compare, Sources */}
      <div className="space-y-2 border-b border-[#E5E7EB] bg-[#F9FAFB]/80 p-3">
        <div className="relative flex items-center">
          <CarFront className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#2563EB]" />
          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            disabled={sending}
            aria-label="Filter chat by vehicle model"
            className="w-full rounded-lg border border-[#E5E7EB] bg-white py-1.5 pr-2.5 pl-8 text-xs font-medium text-[#111827] outline-none focus:border-[#2563EB]"
          >
            <option value="">All Brochures</option>
            {availableModels.map((model) => (
              <option key={model} value={model}>
                {model}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setCompareOpen((prev) => !prev)}
            aria-pressed={compareOpen}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              compareOpen
                ? "border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]"
                : "border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F3F4F6]"
            }`}
          >
            <GitCompareArrows className="h-3.5 w-3.5 text-[#2563EB]" />
            <span>Compare</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileHistoryOpen(false);
              setInspectorOpen((prev) => !prev);
            }}
            aria-pressed={inspectorOpen}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              inspectorOpen
                ? "border-[#F97316] bg-[#FFF7ED] text-[#C2410C]"
                : "border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F3F4F6]"
            }`}
          >
            <PanelRightOpen className="h-3.5 w-3.5 text-[#F97316]" />
            <span>Sources</span>
          </button>
        </div>

        {compareOpen && (
          <div className="space-y-2 rounded-xl border border-[#E5E7EB] bg-white p-2.5">
            <p className="font-mono text-[10px] font-semibold text-[#6B7280] uppercase">
              Compare Matrix
            </p>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
              <select
                value={compareA}
                onChange={(e) => setCompareA(e.target.value)}
                aria-label="First vehicle model to compare"
                className="min-w-0 rounded-lg border border-[#D1D5DB] bg-white px-2 py-1 text-xs font-medium text-[#111827]"
              >
                {compareChoices.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <span className="text-[11px] font-bold text-[#6B7280]">vs</span>
              <select
                value={compareB}
                onChange={(e) => setCompareB(e.target.value)}
                aria-label="Second vehicle model to compare"
                className="min-w-0 rounded-lg border border-[#D1D5DB] bg-white px-2 py-1 text-xs font-medium text-[#111827]"
              >
                {compareChoices.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={sending || compareA === compareB}
              onClick={() => {
                setCompareOpen(false);
                setMobileHistoryOpen(false);
                submitQuestion(
                  `Compare Hyundai ${compareA} and Hyundai ${compareB}.`
                );
              }}
              className="w-full rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              Run Comparison
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-2.5">
        {loadingSessions ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-[#6B7280]">
            <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
            <span>Loading history...</span>
          </div>
        ) : sessions.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-[#6B7280]">
            No previous conversations yet. Ask a brochure question to start one.
          </div>
        ) : (
          <div className="space-y-1">
            {sessions.map((session) => {
              const isSelected = activeSessionId === session.id;
              const isEditing = editingSessionId === session.id;

              return (
                <div
                  key={session.id}
                  onClick={() => !isEditing && handleSelectSession(session.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (!isEditing && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      handleSelectSession(session.id);
                    }
                  }}
                  className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition-colors ${
                    isSelected
                      ? "bg-[#181B23] text-white"
                      : "text-[#111827] hover:bg-[#F3F4F6]"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleSaveRename(e, session.id);
                            if (e.key === "Escape") setEditingSessionId(null);
                          }}
                          autoFocus
                          className="w-full rounded border border-[#2563EB] bg-white px-1.5 py-0.5 text-xs text-[#111827] outline-none"
                        />
                        <button
                          type="button"
                          onClick={(e) => handleSaveRename(e, session.id)}
                          aria-label="Save title"
                          className="rounded p-1 text-[#10B981] hover:bg-white/10"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <p className="truncate text-xs font-semibold">
                          {session.title}
                        </p>
                        <p
                          className={`mt-0.5 truncate font-mono text-[10px] ${
                            isSelected ? "text-[#9CA3AF]" : "text-[#6B7280]"
                          }`}
                        >
                          {session.vehicle_model ? `${session.vehicle_model} · ` : ""}
                          {formatShortDate(session.updated_at)}
                        </p>
                      </>
                    )}
                  </div>

                  {!isEditing && (
                    <div
                      className="flex items-center gap-0.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSessionId(session.id);
                          setEditingTitle(session.title);
                        }}
                        aria-label={`Rename ${session.title}`}
                        className={`rounded-md p-1 ${
                          isSelected
                            ? "text-[#9CA3AF] hover:text-white"
                            : "text-[#6B7280] hover:text-[#111827]"
                        }`}
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSession(session)}
                        aria-label={`Delete ${session.title}`}
                        className={`rounded-md p-1 ${
                          isSelected
                            ? "text-[#9CA3AF] hover:text-[#F87171]"
                            : "text-[#6B7280] hover:text-[#EF4444]"
                        }`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-[calc(100dvh-6.25rem)] min-h-[520px] gap-4">
      {/* Left Collapsible History Rail (Desktop) */}
      {historyOpen && (
        <aside className="hidden w-60 shrink-0 overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xs xl:w-68 lg:block">
          {historyRailContent}
        </aside>
      )}

      {/* Mobile History Drawer */}
      {mobileHistoryOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0F1117]/60 backdrop-blur-xs"
            onClick={() => setMobileHistoryOpen(false)}
          />
          <div className="relative z-50 h-full w-72 bg-white shadow-2xl">
            {historyRailContent}
          </div>
        </div>
      )}

      {/* Center Main Chat Conversation Area */}
      <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xs">
        {/* Top Studio Toolbar */}
        <div className="flex items-center justify-between gap-2.5 border-b border-[#E5E7EB] bg-white px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            {!historyOpen && (
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                aria-label="Open conversation history"
                className="hidden rounded-lg border border-[#E5E7EB] p-1.5 text-[#374151] hover:bg-[#F3F4F6] lg:inline-flex"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#F3F4F6] lg:hidden"
            >
              <MessageSquare className="h-3.5 w-3.5 text-[#2563EB]" />
              History
            </button>

            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#181B23] text-[#3B82F6]">
              <Sparkles className="h-4 w-4 text-[#FB923C]" />
            </div>

            <div className="min-w-0">
              <h2 className="truncate font-display text-sm font-bold text-[#111827]">
                {activeSessionObj?.title || "AI Consultation Studio"}
              </h2>
              <p className="truncate text-[11px] text-[#6B7280]">
                Grounded specs, comparison matrices &amp; cited Hyundai brochures
              </p>
            </div>
          </div>
        </div>

        {errorMessage && (
          <div className="px-4 pt-3 sm:px-5">
            <ErrorBanner
              message={errorMessage}
              onDismiss={() => setErrorMessage("")}
            />
          </div>
        )}

        {/* Chat Stream */}
        <div className="flex-1 overflow-y-auto bg-[#F3F4F6] p-4 sm:p-6">
          {loadingMessages ? (
            <div className="flex h-full items-center justify-center gap-2 text-sm text-[#6B7280]">
              <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
              <span>Loading conversation...</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#181B23] text-[#3B82F6] shadow-xs">
                <Bot className="h-6 w-6" />
              </div>
              <h3 className="mt-4 font-display text-lg font-bold text-[#111827]">
                Hyundai Brochure Intelligence Studio
              </h3>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#6B7280] sm:text-sm">
                Ask about vehicle specifications, trim differences, safety systems,
                or buyer recommendations. Every answer cites verified PDF pages.
              </p>

              {availableModels.length > 0 ? (
                <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                  <span className="text-[11px] font-medium text-[#6B7280]">
                    Indexed brochures:
                  </span>
                  {availableModels.map((model) => (
                    <span
                      key={model}
                      className="rounded-md border border-[#2563EB]/25 bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1D4ED8]"
                    >
                      {model}
                    </span>
                  ))}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate("/vault")}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-semibold text-[#111827] hover:border-[#2563EB]"
                >
                  <BookOpen className="h-3.5 w-3.5 text-[#2563EB]" />
                  Open Brochure Vault
                </button>
              )}

              <div className="mt-6 grid w-full gap-2.5 sm:grid-cols-2">
                {SUGGESTED_QUESTIONS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => submitQuestion(prompt)}
                    disabled={sending}
                    className="rounded-xl border border-[#E5E7EB] bg-white p-3.5 text-left text-xs font-medium text-[#111827] shadow-2xs transition-colors hover:border-[#2563EB] hover:bg-[#EFF6FF]/40 disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                const rawContent = String(msg.content || "").trim();
                const isUnsupportedNotice =
                  !isUser &&
                  (rawContent === FALLBACK_UNAVAILABLE_TEXT ||
                    /^Cannot (?:complete a side-by-side comparison|recommend between)\b/i.test(
                      rawContent
                    ));
                const hasTable =
                  !isUser && /\n\|[\s:-]+\|/.test(String(msg.content || ""));

                return (
                  <div
                    key={msg.id}
                    className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}
                  >
                    {!isUser && (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#181B23] text-[#3B82F6]">
                        <Bot className="h-4 w-4" />
                      </div>
                    )}

                    <div
                      className={`min-w-0 overflow-hidden rounded-2xl px-4 py-3.5 ${
                        hasTable
                          ? "flex-1 max-w-[calc(100%-2.75rem)] sm:max-w-[92%]"
                          : "max-w-[calc(100%-2.75rem)] sm:max-w-[78%]"
                      } ${
                        isUser
                          ? "bg-[#181B23] text-white shadow-xs"
                          : isUnsupportedNotice
                            ? "border border-[#F97316]/35 bg-[#FFF7ED] text-[#111827] shadow-2xs"
                            : "border border-[#E5E7EB] bg-white text-[#111827] shadow-2xs"
                      }`}
                    >
                      {isUnsupportedNotice ? (
                        <div className="space-y-2.5">
                          <div className="flex items-start gap-2.5 text-sm">
                            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#F97316]" />
                            <div className="space-y-1">
                              <p className="font-mono text-[10px] font-semibold tracking-wider text-[#C2410C] uppercase">
                                Knowledge Base Notice
                              </p>
                              <p className="text-xs leading-relaxed text-[#374151] sm:text-sm">
                                {msg.content}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => navigate("/vault")}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#F97316]/30 bg-white px-2.5 py-1 text-xs font-semibold text-[#C2410C] hover:bg-orange-50"
                          >
                            <BookOpen className="h-3.5 w-3.5" />
                            Browse Brochure Vault
                          </button>
                        </div>
                      ) : isUser ? (
                        <p className="whitespace-pre-line text-sm leading-relaxed text-white">
                          {msg.content}
                        </p>
                      ) : (
                        <MarkdownMessage content={msg.content} />
                      )}

                      {!isUser &&
                        Array.isArray(msg.sources) &&
                        msg.sources.length > 0 && (
                          <div className="mt-3.5 border-t border-[#E5E7EB] pt-3">
                            <p className="mb-2 font-mono text-[10px] font-semibold tracking-wider text-[#6B7280] uppercase">
                              Verified Brochure Sources (Click to Inspect)
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {msg.sources.map((src, idx) => {
                                const resolvedType =
                                  src.source_type ||
                                  (src.visibility === "central" ||
                                  documentsById[src.document_id]?.visibility ===
                                    "global"
                                    ? "Central"
                                    : "Private");
                                const isCentral = resolvedType === "Central";
                                const hasDuplicateFilename = msg.sources.some(
                                  (other) =>
                                    other.filename === src.filename &&
                                    other.document_id !== src.document_id
                                );
                                const isInspected =
                                  activeCitation?.document_id === src.document_id &&
                                  activeCitation?.page_number === src.page_number &&
                                  (activeCitation?.chunk_index == null ||
                                    activeCitation?.chunk_index === src.chunk_index);

                                return (
                                  <button
                                    key={`${src.document_id}-${src.page_number}-${src.chunk_index ?? idx}`}
                                    type="button"
                                    onClick={() => handleOpenCitation(src)}
                                    className={`inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                      isInspected
                                        ? "border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]"
                                        : "border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] hover:border-[#2563EB]"
                                    }`}
                                  >
                                    <FileText className="h-3 w-3 shrink-0 text-[#2563EB]" />
                                    <span className="max-w-[8.5rem] truncate sm:max-w-44">
                                      {src.filename}
                                    </span>
                                    {hasDuplicateFilename && src.document_id && (
                                      <span className="font-mono text-[10px] text-[#6B7280]">
                                        #{src.document_id.slice(0, 4)}
                                      </span>
                                    )}
                                    <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#111827] ring-1 ring-[#E5E7EB]">
                                      P.{src.page_number}
                                    </span>
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                        isCentral
                                          ? "bg-[#EFF6FF] text-[#1D4ED8]"
                                          : "bg-[#181B23] text-white"
                                      }`}
                                    >
                                      {resolvedType}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                    </div>

                    {isUser && (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#E5E7EB] text-[#111827]">
                        <User className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                );
              })}

              {sending && (
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#181B23] text-[#3B82F6]">
                    <Bot className="h-4 w-4" />
                  </div>
                  <div className="inline-flex items-center gap-2.5 rounded-2xl border border-[#E5E7EB] bg-white px-4 py-3 text-xs font-medium text-[#6B7280] shadow-2xs">
                    <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
                    <span>Searching indexed brochures and generating cited response...</span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Composer */}
        <form
          onSubmit={handleFormSubmit}
          className="border-t border-[#E5E7EB] bg-white p-3 sm:p-4"
        >
          <div className="flex items-end gap-2.5">
            <textarea
              ref={composerRef}
              rows={2}
              value={questionInput}
              onChange={(e) => setQuestionInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={sending}
              placeholder="Ask about Hyundai specs, variants, comparisons, or buyer recommendations..."
              className="max-h-32 min-h-[44px] flex-1 resize-none rounded-xl border border-[#D1D5DB] bg-[#F9FAFB] px-3.5 py-2.5 text-sm text-[#111827] outline-none transition-colors focus:border-[#2563EB] focus:bg-white focus:ring-2 focus:ring-[#2563EB]/20 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={sending || !questionInput.trim()}
              className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-[#6B7280]">
            Press Enter to send · Shift+Enter for a new line.
          </p>
        </form>
      </section>

      {/* Right Collapsible Source Inspector Panel (Desktop) */}
      {inspectorOpen && (
        <aside className="hidden w-80 shrink-0 overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xs xl:block">
          <SourceInspectorDrawer
            citation={activeCitation}
            documentMeta={
              activeCitation?.document_id
                ? documentsById[activeCitation.document_id]
                : null
            }
            downloading={downloadingCitation}
            onDownload={handleDownloadCitedDocument}
            onOpenVault={() => navigate("/vault")}
            onClose={() => setInspectorOpen(false)}
          />
        </aside>
      )}

      {/* Mobile / Smaller Desktop Overlay Source Inspector */}
      {inspectorOpen && (
        <div className="fixed inset-0 z-40 flex justify-end xl:hidden">
          <div
            className="fixed inset-0 bg-[#0F1117]/60 backdrop-blur-xs"
            onClick={() => setInspectorOpen(false)}
          />
          <div className="relative z-50 h-full w-80 max-w-full bg-white shadow-2xl">
            <SourceInspectorDrawer
              citation={activeCitation}
              documentMeta={
                activeCitation?.document_id
                  ? documentsById[activeCitation.document_id]
                  : null
              }
              downloading={downloadingCitation}
              onDownload={handleDownloadCitedDocument}
              onOpenVault={() => {
                setInspectorOpen(false);
                navigate("/vault");
              }}
              onClose={() => setInspectorOpen(false)}
            />
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDeleteSession)}
        title="Delete Conversation?"
        description={
          confirmDeleteSession
            ? `Permanently delete "${confirmDeleteSession.title}" and all its messages?`
            : ""
        }
        confirmLabel="Delete Session"
        busy={deletingSession}
        onCancel={() => setConfirmDeleteSession(null)}
        onConfirm={handleConfirmDeleteSession}
      />
    </div>
  );
}

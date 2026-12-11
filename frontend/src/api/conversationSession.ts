import type { ConversationResponse, MessageHistoryParams, MessageHistoryResponse, MessageResponse, SendMessageRequest } from "../types/conversation";
import type { ReservationDetails } from "../types/reservation";
import type { ConnectionStatus } from "./conversationSocket";
import { mergeMessages } from "../utils/conversationMessages.ts";

export type AccessError = "unauthenticated" | "inaccessible" | "unavailable";
type Operation = "refresh" | "older" | "send";

export interface ConversationState {
    conversation: ConversationResponse | null;
    reservation: ReservationDetails | null;
    contextLoading: boolean;
    contextError: boolean;
    messages: MessageResponse[];
    nextCursor: string | null;
    loading: boolean;
    fatalError: AccessError | "load" | null;
    operation: Operation | null;
    operationError: Operation | "invalidMessage" | null;
    connectionStatus: ConnectionStatus | "local";
}

export const emptyConversation: ConversationState = {
    conversation: null, reservation: null, contextLoading: false, contextError: false, messages: [], nextCursor: null,
    loading: true, fatalError: null, operation: null, operationError: null, connectionStatus: "connecting",
};

interface SessionOptions {
    conversationId: string;
    userId: string | undefined;
    expiresAt?: number;
    isCurrent: () => boolean;
    onChange: (state: ConversationState) => void;
    getConversation: (id: string, signal: AbortSignal) => Promise<ConversationResponse>;
    getReservation: (id: string, signal: AbortSignal) => Promise<ReservationDetails>;
    getHistory: (id: string, params: MessageHistoryParams, signal: AbortSignal) => Promise<MessageHistoryResponse>;
    sendMessage: (id: string, data: SendMessageRequest, signal: AbortSignal) => Promise<MessageResponse>;
    connect?: (callbacks: {
        isCurrent: () => boolean;
        onStatus: (status: ConnectionStatus) => void;
        onReady: () => void;
        onMessage: (message: MessageResponse) => void;
        onError: (code: string) => void;
    }) => () => void;
}

function accessError(error: unknown): AccessError | null {
    const status = error && typeof error === "object" && "status" in error ? error.status : null;
    if (status === 401) return "unauthenticated";
    if (status === 403 || status === 404) return "inaccessible";
    if (status === 409 || status === 410) return "unavailable";
    return null;
}

// One synchronization scope per conversation and JWT. Only the socket manages retries.
export function createConversationSession(options: SessionOptions) {
    let state = { ...emptyConversation };
    let active = true;
    let stopSocket = () => {};
    let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    const requests = new AbortController();
    const current = () => {
        if (!active || !options.isCurrent()) return false;
        // Also check at operation/callback boundaries when browser suspension delays timers.
        if (options.expiresAt !== undefined && options.expiresAt <= Date.now()) {
            deny("unauthenticated");
            return false;
        }
        return true;
    };
    const history = (params: MessageHistoryParams = {}) => options.getHistory(options.conversationId, { limit: 50, ...params }, requests.signal);
    let anchor: string | null = null;
    let initialized = false;
    let syncPromise: Promise<boolean> | null = null;
    let syncAgain = false;
    let buffered: MessageResponse[] = [];
    let busy = false;
    const uncertainSends = new Map<string, string | null>();

    function update(patch: Partial<ConversationState>) {
        if (!current()) return;
        state = { ...state, ...patch };
        options.onChange(state);
    }

    function stop() {
        active = false;
        clearTimeout(fallbackTimer);
        clearTimeout(expiryTimer);
        stopSocket();
        requests.abort();
        buffered = [];
    }

    function deny(error: AccessError) {
        // Do not call current()/update() here: current() itself enforces expiration.
        if (!active || !options.isCurrent()) return;
        state = { ...state, conversation: null, reservation: null, contextLoading: false, contextError: false, messages: [], nextCursor: null,
            fatalError: error, loading: false, operation: null,
            connectionStatus: error === "unauthenticated" ? "authenticationError" : "subscriptionError" };
        options.onChange(state);
        stop();
    }

    function scheduleExpiry() {
        if (!current() || options.expiresAt === undefined) return;
        expiryTimer = setTimeout(scheduleExpiry, Math.min(options.expiresAt - Date.now(), 2_147_483_647));
    }

    function failure(error: unknown, action: Operation) {
        const fatal = accessError(error);
        if (fatal) deny(fatal);
        else if (action === "send" || (state.operationError !== "send" && state.operationError !== "invalidMessage")) {
            update({ operationError: action === "send" && (error as { status?: number })?.status === 400 ? "invalidMessage" : action });
        }
    }

    function merge(incoming: MessageResponse[]) {
        return mergeMessages(state.messages, incoming.filter(message => message.conversationId === options.conversationId));
    }

    function synchronize(): Promise<boolean> {
        if (!current()) return Promise.resolve(false);
        if (syncPromise) { syncAgain = true; return syncPromise; }
        syncPromise = (async () => {
            let synchronized: boolean;
            do {
                synchronized = false;
                syncAgain = false;
                try {
                    let page = await history();
                    if (!current()) return false;
                    const newestId = page.items[0]?.id ?? null;
                    const incoming = [...page.items];
                    const cursors = new Set<string>();
                    // Live echoes and POST results cannot prove that preceding messages were received.
                    // The recovery anchor is always the last completed REST snapshot.
                    while (initialized && page.hasMore && page.nextCursor && !page.items.some(message => message.id === anchor)) {
                        if (cursors.has(page.nextCursor)) throw new Error("Repeated history cursor");
                        cursors.add(page.nextCursor);
                        page = await history({ cursor: page.nextCursor });
                        if (!current()) return false;
                        incoming.push(...page.items);
                    }
                    if (!current()) return false;
                    const nextCursor = !initialized ? (page.hasMore ? page.nextCursor : null)
                        : !page.hasMore ? null : state.nextCursor;
                    anchor = newestId;
                    initialized = true;
                    update({ messages: merge([...incoming, ...buffered]), nextCursor, loading: false, fatalError: null,
                        operationError: state.operationError === "refresh" ? null : state.operationError });
                    buffered = [];
                    synchronized = true;
                } catch (error) {
                    if (!current()) return false;
                    if (!initialized) {
                        const fatal = accessError(error);
                        if (fatal) { deny(fatal); return false; }
                        update({ fatalError: "load", loading: false });
                    } else failure(error, "refresh");
                    update({ messages: merge(buffered) });
                    buffered = [];
                }
            } while (syncAgain && current());
            return synchronized;
        })().finally(() => { syncPromise = null; });
        return syncPromise;
    }

    function reconnect() {
        if (!current() || !state.conversation) return;
        if (!options.connect) {
            update({ connectionStatus: "local" });
            void synchronize();
            return;
        }
        clearTimeout(fallbackTimer);
        stopSocket();
        stopSocket = options.connect({
            isCurrent: current,
            onStatus: connectionStatus => {
                update({ connectionStatus });
                if (connectionStatus === "transportError" || connectionStatus === "disconnected") {
                    clearTimeout(fallbackTimer);
                    if (!initialized) void synchronize();
                }
            },
            onReady: () => {
                clearTimeout(fallbackTimer);
                void synchronize();
            },
            onMessage: message => {
                if (!current() || message.conversationId !== options.conversationId) return;
                if (syncPromise || !initialized) buffered.push(message);
                else update({ messages: merge([message]) });
            },
            onError: code => {
                if (code === "UNAUTHENTICATED") deny("unauthenticated");
                else if (code === "CONVERSATION_NOT_FOUND") deny("inaccessible");
                else if (code === "CONVERSATION_UNAVAILABLE") deny("unavailable");
                else if (code === "INVALID_MESSAGE") update({ operationError: "invalidMessage" });
                else {
                    update({ connectionStatus: "subscriptionError" });
                    clearTimeout(fallbackTimer);
                    if (!initialized) void synchronize();
                }
            },
        });
        // Creating the socket can synchronously reject access.
        if (!current()) { stopSocket(); return; }
        fallbackTimer = setTimeout(() => { if (!initialized) void synchronize(); }, 2000);
    }

    async function start() {
        scheduleExpiry();
        if (!current()) return;
        try {
            if (!options.userId) { deny("unauthenticated"); return; }
            const conversation = await options.getConversation(options.conversationId, requests.signal);
            if (!current()) return;
            if (conversation.id !== options.conversationId
                || (options.userId !== conversation.guestUserId && options.userId !== conversation.ownerUserId)) {
                deny("inaccessible"); return;
            }
            update({ conversation });
            void retryContext();
            reconnect();
        } catch (error) {
            if (!current()) return;
            const fatal = accessError(error);
            if (fatal) deny(fatal);
            else update({ fatalError: "load", loading: false });
        }
    }

    async function loadHistory(action: "refresh" | "older") {
        if (!current() || busy || !state.conversation || (action === "older" && !state.nextCursor)) return;
        busy = true;
        update({ operation: action, operationError: state.operationError === action ? null : state.operationError });
        try {
            if (action === "refresh") await synchronize();
            else {
                const cursor = state.nextCursor;
                const page = await history({ cursor });
                if (!current()) return;
                // Recovery can already have reached the end of older history.
                update({ messages: merge(page.items), nextCursor: state.nextCursor === cursor ? (page.hasMore ? page.nextCursor : null) : state.nextCursor });
            }
        } catch (error) { if (current()) failure(error, action); }
        finally { busy = false; update({ operation: null }); }
    }

    async function send(content: string): Promise<boolean> {
        if (!current() || busy || !state.conversation) return false;
        busy = true;
        update({ operation: "send", operationError: null });
        let lastKnownId = state.messages.at(-1)?.id ?? null;
        try {
            if (uncertainSends.has(content)) {
                // A POST response may be lost after persistence. Check authoritative
                // history before allowing the same draft to be submitted again.
                if (!await synchronize() || !current()) {
                    update({ operationError: "send" });
                    return false;
                }
                const previousId = uncertainSends.get(content);
                const afterPrevious = state.messages.findIndex(message => message.id === previousId) + 1;
                if (state.messages.slice(afterPrevious).some(message =>
                    message.senderUserId === options.userId && message.content === content)) {
                    uncertainSends.delete(content);
                    return true;
                }
                lastKnownId = state.messages.at(-1)?.id ?? null;
            }
            const message = await options.sendMessage(options.conversationId, { content }, requests.signal);
            if (!current()) return false;
            if (message.conversationId !== options.conversationId) throw new Error("Unexpected conversation");
            uncertainSends.delete(content);
            update({ messages: merge([message]) });
            return true;
        } catch (error) {
            if (current()) {
                const status = (error as { status?: number })?.status;
                if (!status || status >= 500) uncertainSends.set(content, lastKnownId);
                else uncertainSends.delete(content);
                failure(error, "send");
            }
            return false;
        }
        finally { busy = false; update({ operation: null }); }
    }

    async function retryContext() {
        if (!current() || !state.conversation || state.contextLoading) return;
        update({ contextLoading: true });
        try {
            const reservation = await options.getReservation(state.conversation.reservationId, requests.signal);
            update({ reservation, contextLoading: false, contextError: false });
        } catch {
            update({ contextLoading: false, contextError: true });
        }
    }

    return { start, stop, reconnect, loadHistory, send, retryContext };
}

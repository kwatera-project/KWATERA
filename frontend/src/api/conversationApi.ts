import { GATEWAY_BASE_URL, IS_DEMO_MODE } from "./apiConfig";
import { ConversationApiError } from "./conversationApiError";
import {
    getDemoConversation, getDemoMessageHistory, listDemoConversations,
    openDemoConversation, saveDemoMessage, translateDemoMessage,
} from "../demo/demoConversations";
import type {
    ConversationResponse,
    MessageHistoryParams,
    MessageHistoryResponse,
    MessageResponse,
    SendMessageRequest,
} from "../types/conversation";

export { ConversationApiError } from "./conversationApiError";

async function request<T>(path: string, fallbackMessage: string, init?: RequestInit): Promise<T> {
    const token = localStorage.getItem("token");
    if (!token) {
        throw new ConversationApiError("Log in to access conversations", 401);
    }

    let response: Response;
    try {
        response = await fetch(`${GATEWAY_BASE_URL}${path}`, {
            ...init,
            headers: {
                ...init?.headers,
                Authorization: `Bearer ${token}`,
            },
        });
    } catch (cause) {
        throw new ConversationApiError("Unable to reach the conversation service", null, { cause });
    }

    if (!response.ok) {
        const errorData = await response.json().catch(() => null) as {
            message?: string;
            detail?: string;
            error?: string;
        } | null;
        const message = errorData?.message || errorData?.detail || errorData?.error;
        throw new ConversationApiError(
            typeof message === "string" ? message : `${fallbackMessage} (HTTP ${response.status})`,
            response.status,
        );
    }

    return response.json();
}

export async function getOrCreateConversation(reservationId: string): Promise<ConversationResponse> {
    if (IS_DEMO_MODE) return openDemoConversation(reservationId);
    return request(
        `/api/v1/reservations/${encodeURIComponent(reservationId)}/conversation`,
        "Failed to get or create conversation",
        { method: "PUT" },
    );
}

export async function getConversations(): Promise<ConversationResponse[]> {
    if (IS_DEMO_MODE) return listDemoConversations();
    return request("/api/v1/conversations", "Failed to fetch conversations");
}

export async function translateMessage(conversationId: string, messageId: string, targetLanguage: string, signal?: AbortSignal): Promise<{ translatedText: string; sourceLanguage: string; targetLanguage: string }> {
    if (IS_DEMO_MODE) return translateDemoMessage(conversationId, messageId, targetLanguage);
    return request(
        `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/translation`,
        "Failed to translate message",
        { method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ targetLanguage }) },
    );
}

export async function getConversation(conversationId: string, signal?: AbortSignal): Promise<ConversationResponse> {
    if (IS_DEMO_MODE) return getDemoConversation(conversationId);
    return request(
        `/api/v1/conversations/${encodeURIComponent(conversationId)}`,
        "Failed to fetch conversation",
        { signal },
    );
}

export async function sendMessage(
    conversationId: string,
    data: SendMessageRequest,
    signal?: AbortSignal,
): Promise<MessageResponse> {
    if (IS_DEMO_MODE) return saveDemoMessage(conversationId, data.content);
    return request(
        `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages`,
        "Failed to send message",
        {
            method: "POST",
            signal,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content: data.content }),
        },
    );
}

export async function getMessageHistory(
    conversationId: string,
    params: MessageHistoryParams = {},
    signal?: AbortSignal,
): Promise<MessageHistoryResponse> {
    if (IS_DEMO_MODE) return getDemoMessageHistory(conversationId, params);
    const query = new URLSearchParams();
    if (params.limit !== undefined) {
        query.set("limit", params.limit.toString());
    }
    if (params.cursor !== undefined && params.cursor !== null) {
        query.set("cursor", params.cursor);
    }

    return request(
        `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages${query.size ? `?${query}` : ""}`,
        "Failed to fetch message history",
        { signal },
    );
}

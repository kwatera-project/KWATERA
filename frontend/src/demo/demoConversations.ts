import { ConversationApiError } from "../api/conversationApiError";
import type { ConversationResponse, MessageHistoryParams, MessageResponse } from "../types/conversation";
import { MESSAGE_LIMIT, normalizeMessage } from "../utils/conversationMessages";
import { demoReservations, type DemoReservation } from "./demoReservations";
import { readDemoData } from "./demoStorage";
import { demoUsers, getActiveDemoUser } from "./demoUsers";

const conversationIdFor = (reservationId: string) => `demo-conversation-${reservationId.replace("demo-reservation-", "")}`;
const sampleConversationId = conversationIdFor("demo-reservation-0017");
export const DEMO_CONVERSATIONS_CHANGED = "kwatera-demo-conversations-changed";

const sampleMessages = [
    {
        id: "demo-message-arrival",
        conversationId: sampleConversationId,
        senderUserId: demoUsers.guest.id,
        content: "Hi! Can we check in after 8 p.m.?",
        createdAt: "2026-07-02T17:00:00Z",
        sourceLanguage: "en",
        translatedText: "Dzień dobry! Czy możemy zameldować się po 20:00?",
    },
    {
        id: "demo-message-key",
        conversationId: sampleConversationId,
        senderUserId: demoUsers.owner.id,
        content: "Tak, klucz będzie w skrytce obok drzwi.",
        createdAt: "2026-07-02T17:15:00Z",
        sourceLanguage: "pl",
        translatedText: "Yes, the key will be in the lockbox by the door.",
    },
];

type StoredConversation = { createdAt: string; messages: MessageResponse[] };
const storageKey = (id: string) => `kwatera-demo-conversation:${id}`;

function readConversation(reservation: DemoReservation) {
    const id = conversationIdFor(reservation.id);
    return readDemoData<StoredConversation | null>(storageKey(id), id === sampleConversationId
        ? { createdAt: sampleMessages[0].createdAt, messages: sampleMessages.map(({id, conversationId, senderUserId, content, createdAt}) =>
            ({id, conversationId, senderUserId, content, createdAt})) }
        : null);
}

function participant(reservation: DemoReservation, user: ReturnType<typeof getActiveDemoUser>) {
    if (!user || user.role === "ROLE_ADMIN") return false;
    return reservation.userId === user.id || (user.role === "ROLE_OWNER" && reservation.ownerEmail === user.email);
}

export function canOpenDemoConversation(reservationId: string, token: string) {
    const reservation = demoReservations.find(item => item.id === reservationId);
    return !!reservation && participant(reservation, getActiveDemoUser(token));
}

function requireDemoUser() {
    const user = getActiveDemoUser();
    if (!user) throw new ConversationApiError("Log in to access conversations", 401);
    return user;
}

function requireParticipant(reservation: DemoReservation | undefined, user: ReturnType<typeof requireDemoUser>) {
    if (!reservation || !participant(reservation, user)) {
        throw new ConversationApiError("Conversation not found", 404);
    }
    if (reservation.status === "BLOCKED") throw new ConversationApiError("Conversation unavailable", 409);
    return reservation;
}

function toConversation(reservation: DemoReservation, stored: StoredConversation): ConversationResponse {
    return {
        id: conversationIdFor(reservation.id),
        reservationId: reservation.id,
        guestUserId: reservation.userId,
        ownerUserId: demoUsers.owner.id,
        reservationStatus: reservation.status as ConversationResponse["reservationStatus"],
        createdAt: stored.createdAt,
        lastMessageAt: stored.messages.at(-1)?.createdAt ?? null,
        retentionExpiresOn: null,
    };
}

function requireConversation(id: string) {
    const user = requireDemoUser();
    const reservation = requireParticipant(demoReservations.find(item => conversationIdFor(item.id) === id), user);
    const stored = readConversation(reservation);
    if (!stored) throw new ConversationApiError("Conversation not found", 404);
    return { user, stored, reservation };
}

export function openDemoConversation(reservationId: string) {
    const user = requireDemoUser();
    const reservation = requireParticipant(demoReservations.find(item => item.id === reservationId), user);
    const existing = readConversation(reservation);
    if (existing) return toConversation(reservation, existing);

    const stored = { createdAt: new Date().toISOString(), messages: [] };
    localStorage.setItem(storageKey(conversationIdFor(reservation.id)), JSON.stringify(stored));
    return toConversation(reservation, stored);
}

export function listDemoConversations() {
    const user = requireDemoUser();
    return demoReservations.filter(reservation => participant(reservation, user)).flatMap(reservation => {
        const stored = readConversation(reservation);
        return stored ? [toConversation(reservation, stored)] : [];
    });
}

export function getDemoConversation(id: string) {
    const { reservation, stored } = requireConversation(id);
    return toConversation(reservation, stored);
}

export function saveDemoMessage(id: string, content: string): MessageResponse {
    const { user, stored } = requireConversation(id);
    const trimmed = normalizeMessage(content);
    if (!trimmed || content.length > MESSAGE_LIMIT) throw new ConversationApiError("Invalid message", 400);
    const message = {
        id: crypto.randomUUID(), conversationId: id, senderUserId: user.id,
        content: trimmed, createdAt: new Date().toISOString(),
    };
    stored.messages.push(message);
    localStorage.setItem(storageKey(id), JSON.stringify(stored));
    window.dispatchEvent(new Event(DEMO_CONVERSATIONS_CHANGED));
    return message;
}

export function getDemoMessageHistory(id: string, { limit = 50, cursor }: MessageHistoryParams) {
    const { stored } = requireConversation(id);
    const newestFirst = [...stored.messages].reverse();
    const start = cursor ? newestFirst.findIndex(message => message.id === cursor) + 1 : 0;
    if (cursor && !start) throw new ConversationApiError("Invalid cursor", 400);
    const items = newestFirst.slice(start, start + limit);
    const hasMore = start + items.length < newestFirst.length;
    return { items, hasMore, nextCursor: hasMore ? items.at(-1)?.id ?? null : null };
}

export function hasDemoMessageTranslation(conversationId: string, messageId: string, language: string) {
    return sampleMessages.some(message => message.conversationId === conversationId && message.id === messageId
        && message.sourceLanguage !== language);
}

export function translateDemoMessage(conversationId: string, messageId: string, targetLanguage: string) {
    requireConversation(conversationId);
    const message = sampleMessages.find(item => item.conversationId === conversationId && item.id === messageId);
    if (!message) throw new ConversationApiError("Translation not found", 404);
    const { sourceLanguage, translatedText, content } = message;
    return { sourceLanguage, targetLanguage, translatedText: sourceLanguage === targetLanguage ? content : translatedText };
}

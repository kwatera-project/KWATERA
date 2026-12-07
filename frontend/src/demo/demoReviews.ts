import type { ReviewAiSummary, ReviewPageDto, ReviewResponseDto, ReviewTranslationResponse } from "../types/review";
import { demoUnitsByProperty } from "./demoProperties";
import { demoReservations } from "./demoReservations";
import { readDemoData } from "./demoStorage";
import { getActiveDemoUser, type DemoUser } from "./demoUsers";

type Language = "pl" | "en";
type Localized = Record<Language, string>;
type ReviewScope = "property" | "unit";

function reviewExample(reservationId: string, rating: number, language: Language, text: Localized, pro: Localized, con?: Localized) {
    const reservation = demoReservations.find(item => item.id === reservationId);
    if (!reservation) throw new Error(`Missing reservation for demo review: ${reservationId}`);
    const review = {
        id: reservationId.replace("reservation", "review"),
        reservationId,
        authorId: reservation.userId,
        unitId: reservation.unitId,
        rating,
        comment: text[language],
        createdAt: `${reservation.endDate}T12:00:00Z`,
        updatedAt: null,
    };
    return { review, language, text, pro, con };
}

const examples = [
    reviewExample("demo-reservation-0027", 5, "pl", {
        pl: "W domku było bardzo czysto, a szlak do lasu zaczynał się tuż za ogrodem.",
        en: "The cabin was very clean, and the forest trail started right behind the garden.",
    }, { pl: "Czysty domek przy leśnym szlaku", en: "Clean cabin by a forest trail" }),
    reviewExample("demo-reservation-0028", 4, "en", {
        en: "We loved the fireplace, though the Wi-Fi was slow in the evenings.",
        pl: "Podobał nam się kominek, choć wieczorami Wi-Fi działało wolno.",
    }, { pl: "Przytulny kominek", en: "Cozy fireplace" }, { pl: "Wolne Wi-Fi wieczorami", en: "Slow Wi-Fi in the evenings" }),
    reviewExample("demo-reservation-0006", 4, "pl", {
        pl: "Do starego miasta szliśmy pieszo. Wieczorem było słychać ruch uliczny.",
        en: "We walked to the old town. We could hear traffic in the evening.",
    }, { pl: "Blisko starego miasta", en: "Close to the old town" }, { pl: "Hałas uliczny wieczorem", en: "Evening street noise" }),
    reviewExample("demo-reservation-0029", 5, "en", {
        en: "The bedroom was quiet and the kitchen had everything we needed.",
        pl: "W sypialni było cicho, a w kuchni niczego nam nie brakowało.",
    }, { pl: "Cicha sypialnia i dobrze wyposażona kuchnia", en: "Quiet bedroom and well-equipped kitchen" }),
];

const storageKey = "kwatera-demo-reviews";
const readReviews = () => readDemoData<ReviewResponseDto[]>(storageKey, examples.map(example => example.review));
const writeReviews = (reviews: ReviewResponseDto[]) => localStorage.setItem(storageKey, JSON.stringify(reviews));

function sortedReviews(reviews: ReviewResponseDto[]) {
    return reviews.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

function scopedReviews(kind: ReviewScope, id: string) {
    const unitIds = kind === "unit" ? [id] : (demoUnitsByProperty[id] ?? []).map(unit => unit.id);
    return sortedReviews(readReviews().filter(review => unitIds.includes(review.unitId)));
}

function averageRating(reviews: ReviewResponseDto[]) {
    return reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;
}

export function getDemoReviewPage(kind: ReviewScope, id: string, page: number, size: number): ReviewPageDto {
    const reviews = scopedReviews(kind, id);
    return {
        reviews: reviews.slice(page * size, (page + 1) * size).map(({ id, unitId, rating, comment, createdAt, updatedAt }) => ({
            id, unitId, rating, comment, createdAt: createdAt ?? "", updatedAt,
        })),
        page,
        size,
        totalPages: Math.ceil(reviews.length / size),
        reviewCount: reviews.length,
        averageRating: reviews.length ? averageRating(reviews) : null,
    };
}

function matchingExample(id: string, comment?: string | null) {
    return examples.find(example => example.review.id === id && example.review.comment === comment);
}

export function hasDemoReviewTranslation(id: string, comment?: string | null) {
    return !!matchingExample(id, comment);
}

export function getDemoReviewSummary(kind: ReviewScope, id: string, language: Language): ReviewAiSummary | null {
    const reviews = scopedReviews(kind, id);
    if (!reviews.length) return null;
    const highlights = reviews.flatMap(review => matchingExample(review.id, review.comment) ?? []);
    const average = averageRating(reviews).toLocaleString(language, { maximumFractionDigits: 1 });
    const count = reviews.length;
    return {
        summary: language === "pl"
            ? `Średnia ocena pobytu to ${average}/5. Liczba opinii: ${count}.`
            : `The average stay rating is ${average}/5, based on ${count} ${count === 1 ? "review" : "reviews"}.`,
        pros: highlights.map(example => example.pro[language]),
        cons: highlights.flatMap(example => example.con ? [example.con[language]] : []),
        model: "demo",
    };
}

export function translateDemoReview(id: string, targetLanguage: Language): ReviewTranslationResponse {
    const review = readReviews().find(item => item.id === id);
    const example = matchingExample(id, review?.comment);
    if (!example) throw new Error("No example translation for this review");
    return {
        translatedText: example.text[targetLanguage],
        targetLanguage,
        sourceLanguage: example.language,
        alreadyInTargetLanguage: example.language === targetLanguage,
    };
}

function requireDemoRole(role?: DemoUser["role"]) {
    const user = getActiveDemoUser();
    if (!user || (role && user.role !== role)) throw new Error("Review access denied");
    return user;
}

function checkDemoRating(rating: number) {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error("Rating must be between 1 and 5");
}

export function createDemoReview(reservationId: string, rating: number, comment?: string) {
    const user = requireDemoRole("ROLE_GUEST");
    const reservation = demoReservations.find(item => item.id === reservationId && item.userId === user.id);
    if (reservation?.status !== "COMPLETED" || Date.parse(reservation.endDate) > Date.now()) {
        throw new Error("Only completed reservations can be reviewed");
    }
    checkDemoRating(rating);
    const reviews = readReviews();
    if (reviews.some(review => review.reservationId === reservationId)) throw new Error("Reservation already reviewed");
    const review = {
        id: `demo-review-${crypto.randomUUID()}`, reservationId, authorId: user.id, unitId: reservation.unitId,
        rating, comment, createdAt: new Date().toISOString(), updatedAt: null,
    };
    writeReviews([...reviews, review]);
    return review;
}

export function getDemoMyReviews() {
    const user = requireDemoRole("ROLE_GUEST");
    return sortedReviews(readReviews().filter(review => review.authorId === user.id));
}

export function getDemoReviewDetails(id: string) {
    const user = requireDemoRole();
    const review = readReviews().find(item => item.id === id);
    if (!review || (review.authorId !== user.id && user.role !== "ROLE_ADMIN")) throw new Error("Review not found");
    return review;
}

export function updateDemoReview(id: string, rating?: number, comment?: string) {
    const user = requireDemoRole("ROLE_GUEST");
    const reviews = readReviews();
    const review = reviews.find(item => item.id === id && item.authorId === user.id);
    if (!review) throw new Error("Review not found");
    if (rating !== undefined) checkDemoRating(rating);
    const updated = { ...review, rating: rating ?? review.rating, comment: comment ?? review.comment, updatedAt: new Date().toISOString() };
    writeReviews(reviews.map(item => item.id === id ? updated : item));
    return updated;
}

export function deleteDemoReview(id: string) {
    requireDemoRole("ROLE_ADMIN");
    writeReviews(readReviews().filter(review => review.id !== id));
}

export function getDemoAdminReviews(startDate?: string, endDate?: string, dateType?: string) {
    requireDemoRole("ROLE_ADMIN");
    return sortedReviews(readReviews().filter(review => {
        if (!startDate && !endDate) return true;
        const date = (dateType === "updatedAt" ? review.updatedAt : review.createdAt)?.slice(0, 10);
        return !!date && (!startDate || date >= startDate) && (!endDate || date <= endDate);
    }));
}

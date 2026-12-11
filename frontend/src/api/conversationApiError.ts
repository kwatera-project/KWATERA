export class ConversationApiError extends Error {
    readonly status: number | null;

    constructor(message: string, status: number | null, options?: ErrorOptions) {
        super(message, options);
        this.name = "ConversationApiError";
        this.status = status;
    }
}

import { test, expect, type Page } from "@playwright/test";

const conversation = "conversations/demo-conversation-0017";
const chatReservation = "reservations/demo-reservation-0017";
const completedReservation = "reservations/demo-reservation-0001";
const forest = "property/demo-property-forest-retreat";
const keyMessage = "Tak, klucz będzie w skrytce obok drzwi.";
const keyReview = "W domku było bardzo czysto, a szlak do lasu zaczynał się tuż za ogrodem.";

async function chooseRole(page: Page, role: "guest" | "owner" | "administrator") {
    await page.goto("login");
    await page.getByRole("button", { name: `Continue as ${role}`, exact: true }).click();
}

async function accountLink(page: Page, name: string) {
    await page.getByRole("button", { name: "My Account" }).click();
    await page.getByRole("link", { name, exact: true }).click();
}

async function send(page: Page, text: string) {
    await page.getByRole("textbox", { name: "Your message" }).fill(text);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText(text, { exact: true })).toBeVisible();
}

const demo = test.extend<{ checkDemoNetwork: void }>({
    checkDemoNetwork: [async ({ page }, use) => {
        const backendRequests: string[] = [];
        const sockets: string[] = [];
        await page.route("**/*", route => {
            const request = route.request();
            const url = new URL(request.url());
            const isBackend = /\/(api|ws)(\/|$)/.test(url.pathname)
                || ["fetch", "xhr"].includes(request.resourceType())
                || !["GET", "HEAD"].includes(request.method());
            if (isBackend) backendRequests.push(`${request.method()} ${url.href}`);
            // External photos and map tiles are unnecessary for these flows.
            if (isBackend || url.origin !== "http://127.0.0.1:4174") return route.abort();
            return route.continue();
        });
        page.on("websocket", socket => sockets.push(socket.url()));

        await use();

        expect(backendRequests, "Demo must not request backend data").toEqual([]);
        expect(sockets, "Demo must not open a WebSocket").toEqual([]);
    }, { auto: true }],
});

demo("guest and owner share a local conversation, with access restricted to participants", async ({ page }) => {
    await chooseRole(page, "guest");
    const actions = page.locator(`a[href="/KWATERA/${chatReservation}"]`).locator("..");
    const open = actions.getByRole("button", { name: "Open conversation" });
    const bill = actions.getByRole("link", { name: "View Bill" });
    await expect(open).toBeVisible();
    await expect(bill).toBeVisible();
    expect((await open.boundingBox())?.height).toBe((await bill.boundingBox())?.height);

    await accountLink(page, "Messages");
    await expect(page.getByRole("heading", { name: "Messages" })).toBeVisible();
    await page.locator(`a[href="/KWATERA/${conversation}"]`).click();
    await expect(page.getByText(keyMessage, { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Translate to English" }).click();
    await expect(page.getByText("Yes, the key will be in the lockbox by the door.", { exact: true })).toBeVisible();
    await expect(page.getByText("AI translation", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Show original" }).click();
    await expect(page.getByText(keyMessage, { exact: true })).toBeVisible();

    await page.goto(chatReservation);
    await page.getByRole("button", { name: "Open conversation" }).click();
    await send(page, "Thanks! We'll arrive around nine.");
    expect((await page.reload())?.status()).toBe(404);
    await expect(page).toHaveURL(new RegExp(`/KWATERA/${conversation}$`));
    await expect(page.getByText("Thanks! We'll arrive around nine.", { exact: true })).toBeVisible();

    await chooseRole(page, "owner");
    await accountLink(page, "Reservations");
    const row = page.getByRole("row").filter({ hasText: "Adam Krawczyk" }).filter({ hasText: "Entire Mountain Cabin" });
    await row.getByRole("button", { name: "Open conversation" }).click();
    await expect(page.getByText("Thanks! We'll arrive around nine.", { exact: true })).toBeVisible();
    await send(page, "I'll leave the porch light on.");
    await accountLink(page, "Messages");
    await expect(page.locator(`a[href="/KWATERA/${conversation}"]`)).toBeVisible();

    await chooseRole(page, "guest");
    await page.goto(conversation);
    await expect(page.getByText("I'll leave the porch light on.", { exact: true })).toBeVisible();
    await page.goto("reservations/demo-reservation-0002");
    await expect(page.getByRole("button", { name: "Open conversation" })).toHaveCount(0);

    await chooseRole(page, "administrator");
    await page.getByRole("button", { name: "My Account" }).click();
    await expect(page.getByRole("link", { name: "Messages" })).toHaveCount(0);
    await page.goto("conversations");
    await expect(page.getByText("No conversations yet", { exact: true })).toBeVisible();
    await page.goto(conversation);
    await expect(page.getByRole("alert")).toContainText("you do not have access to it");
    await expect(page.getByText(keyMessage, { exact: true })).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Your message" })).toHaveCount(0);
});

demo("guest publishes and edits a review, and admin filters and deletes it", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-07T12:00:00Z"));
    page.on("dialog", dialog => { void dialog.accept(); });
    await chooseRole(page, "guest");
    await page.goto(completedReservation);
    await page.getByRole("link", { name: "Leave Review" }).click();
    await page.getByPlaceholder("Write your feedback here...").fill("Quiet cabin and a lovely trail.");
    await page.getByRole("button", { name: "Publish review" }).click();
    const edit = page.getByRole("link", { name: "Edit Review" });
    await expect(edit).toBeVisible();
    const reviewPath = (await edit.getAttribute("href"))!;

    await page.goto(forest);
    const propertyReviews = page.getByRole("region", { name: "Property reviews" });
    const roomReviews = page.getByRole("region", { name: "Room reviews" });
    for (const section of [propertyReviews, roomReviews]) {
        await expect(section.getByText("3 reviews", { exact: true })).toBeVisible();
        await expect(section.getByText("4.67", { exact: true })).toBeVisible();
        await expect(section.getByText("Quiet cabin and a lovely trail.", { exact: true })).toBeVisible();
    }

    await accountLink(page, "My Reviews");
    await expect(page.getByRole("heading", { name: "My Reviews", exact: true })).toBeVisible();
    await expect(page.getByText("Quiet cabin and a lovely trail.", { exact: true })).toBeVisible();
    await page.locator(`a[href="${reviewPath}"]`).click();
    await expect(page.getByRole("heading", { name: "Edit review", exact: true })).toBeVisible();
    await page.locator("form button[type=button]").nth(3).click();
    await page.getByPlaceholder("Write your feedback here...").fill("Quiet cabin and a well-marked trail.");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page).toHaveURL(/\/my-reviews$/);

    await page.goto(forest);
    for (const section of [propertyReviews, roomReviews]) {
        await expect(section.getByText("4.33", { exact: true })).toBeVisible();
        await expect(section.getByText("Quiet cabin and a well-marked trail.", { exact: true })).toBeVisible();
    }
    await chooseRole(page, "administrator");
    await accountLink(page, "Reviews");
    const row = page.getByRole("row").filter({ hasText: "Quiet cabin and a well-marked trail." });
    const sampleComment = page.getByText(keyReview, { exact: true });
    await expect(row).toBeVisible();
    await expect(sampleComment).toBeVisible();
    await page.getByRole("combobox").selectOption("updatedAt");
    await page.getByPlaceholder("From", { exact: true }).fill("2026-07-01");
    await page.getByPlaceholder("From", { exact: true }).press("Tab");
    await expect(sampleComment).toHaveCount(0);
    await expect(row).toBeVisible();
    await row.getByRole("link", { name: "View Review Details" }).click();
    await expect(page.getByPlaceholder("Write your feedback here...")).not.toBeEditable();
    await page.goBack();
    await row.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByText("Review deleted successfully")).toBeVisible();
    await page.reload();
    await expect(sampleComment).toBeVisible();
    await expect(row).toHaveCount(0);

    await page.goto(forest);
    for (const section of [propertyReviews, roomReviews]) {
        await expect(section.getByText("2 reviews", { exact: true })).toBeVisible();
        await expect(section.getByText("4.5", { exact: true })).toBeVisible();
        await expect(section.getByText("Quiet cabin and a well-marked trail.", { exact: true })).toHaveCount(0);
    }
    await chooseRole(page, "guest");
    await page.goto(completedReservation);
    await expect(page.getByRole("link", { name: "Leave Review" })).toBeVisible();
});

demo("property and rooms render localized ratings, sample translations and AI summaries", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("language", "pl"));
    const response = await page.goto("property/demo-property-gdansk-city-apartment");
    expect(response?.status()).toBe(404);
    const property = page.getByRole("region", { name: "Opinie o obiekcie" });
    const rooms = page.getByRole("region", { name: "Opinie o pokoju" });
    await expect(property.getByText("4,5", { exact: true })).toBeVisible();
    await expect(rooms).toHaveCount(2);
    await expect(rooms.nth(0).getByText("4", { exact: true })).toBeVisible();
    await expect(rooms.nth(1).getByText("5", { exact: true })).toBeVisible();
    await expect(property.getByRole("heading", { name: "Podsumowanie opinii AI (demo)" })).toBeVisible();

    const english = "The bedroom was quiet and the kitchen had everything we needed.";
    const polish = "W sypialni było cicho, a w kuchni niczego nam nie brakowało.";
    for (const section of [property, rooms.nth(1)]) {
        const review = section.getByText(english, { exact: true }).locator("..");
        await review.getByRole("button", { name: "Przetłumacz", exact: true }).click();
        await expect(section.getByText(polish, { exact: true })).toBeVisible();
        await expect(section.getByText("Tłumaczenie AI", { exact: true })).toBeVisible();
        await section.getByRole("button", { name: "Pokaż oryginał" }).click();
        await expect(section.getByText(english, { exact: true })).toBeVisible();
    }
});

demo("newsletter confirmation and password recovery finish inside the browser", async ({ page }) => {
    await page.goto("./");
    await page.getByPlaceholder("Enter your email address").fill("guest@example.com");
    await page.getByRole("button", { name: "Subscribe", exact: true }).click();
    await expect(page.getByText("Confirmation email simulated. Confirm your subscription here.")).toBeVisible();
    await page.getByRole("button", { name: "Confirm demo subscription" }).click();
    await expect(page.getByText("Demo subscription confirmed. Email delivery was simulated.")).toBeVisible();

    await page.getByRole("navigation").getByRole("link", { name: /^demo login$/i }).click();
    await page.getByRole("link", { name: "Forgot password?" }).click();
    await page.getByPlaceholder("name@example.com").fill("guest@example.com");
    await page.getByRole("button", { name: "Send Reset Link" }).click();
    await expect(page.getByText("Password reset email simulated. Open the link below to continue.")).toBeVisible();
    await page.getByRole("link", { name: "Open demo reset link" }).click();
    expect((await page.reload())?.status()).toBe(404);
    const passwords = page.locator('input[type="password"]');
    await passwords.nth(0).fill("demo-password");
    await passwords.nth(1).fill("demo-password");
    await page.getByRole("button", { name: "Reset Password", exact: true }).click();
    await expect(page).toHaveURL(/\/KWATERA\/login$/);
    await expect(page.getByText("Demo password reset completed.", { exact: false })).toBeVisible();
});

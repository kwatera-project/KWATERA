import { createDemoToken, DEMO_ROLE_STORAGE_KEY, DEMO_TOKEN_STORAGE_KEY, isDemoToken, type DemoRole } from "./demoConfig";
import { decodeJwt } from "../utils/jwtUtils";

export type DemoUser = {
    id: string;
    roleKey: DemoRole;
    role: "ROLE_GUEST" | "ROLE_OWNER" | "ROLE_ADMIN";
    label: string;
    username: string;
    firstName: string;
    lastName: string;
    email: string;
};

export const demoUsers: Record<DemoRole, DemoUser> = {
    guest: {
        id: "demo-user-guest",
        roleKey: "guest",
        role: "ROLE_GUEST",
        label: "Continue as Guest",
        username: "guest3",
        firstName: "Adam",
        lastName: "Krawczyk",
        email: "guest.demo@kwatera.local",
    },
    owner: {
        id: "demo-user-owner",
        roleKey: "owner",
        role: "ROLE_OWNER",
        label: "Continue as Owner",
        username: "owner3",
        firstName: "Piotr",
        lastName: "Wisniewski",
        email: "owner.demo@kwatera.local",
    },
    admin: {
        id: "demo-user-admin",
        roleKey: "admin",
        role: "ROLE_ADMIN",
        label: "Continue as Admin",
        username: "admin.demo",
        firstName: "Kwatera",
        lastName: "Admin",
        email: "admin.demo@kwatera.local",
    },
};

export function getDemoUser(role: DemoRole | null = getSelectedDemoRole()) {
    return role ? demoUsers[role] : demoUsers.guest;
}

export function getSelectedDemoRole(): DemoRole | null {
    const role = localStorage.getItem(DEMO_ROLE_STORAGE_KEY);
    return role === "guest" || role === "owner" || role === "admin" ? role : null;
}

export function getActiveDemoUser(token = localStorage.getItem(DEMO_TOKEN_STORAGE_KEY)) {
    if (!isDemoToken(token)) return undefined;
    const claims = decodeJwt(token);
    if (typeof claims?.exp !== "number" || claims.exp * 1000 <= Date.now()) return undefined;
    return Object.values(demoUsers).find(user => user.id === claims.userId && user.role === claims.role);
}

export function signInAsDemoRole(role: DemoRole) {
    const user = demoUsers[role];
    const token = createDemoToken({
        sub: user.email,
        userId: user.id,
        role: user.role,
        firstName: user.firstName,
        lastName: user.lastName,
        demoRole: role,
    });

    localStorage.setItem(DEMO_TOKEN_STORAGE_KEY, token);
    localStorage.setItem(DEMO_ROLE_STORAGE_KEY, role);
    window.dispatchEvent(new Event("kwatera-demo-auth"));
}

export function readDemoData<T>(key: string, initialValue: T): T {
    const value = localStorage.getItem(key);
    if (value === null) return initialValue;
    try {
        return JSON.parse(value) ?? initialValue;
    } catch {
        return initialValue;
    }
}

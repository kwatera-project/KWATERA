import { IS_DEMO_MODE } from "../api/apiConfig";
import { useTranslation } from "react-i18next";

export default function DemoModeBanner({ inline = false }: { inline?: boolean }) {
    const { t } = useTranslation();
    if (!IS_DEMO_MODE) return null;

    return (
        <div className={`border border-amber-200 bg-amber-50/95 px-3 py-1.5 text-[11px] sm:text-xs font-bold text-amber-900 ${inline
            ? "text-center"
            : "pointer-events-none fixed bottom-3 right-3 z-[900] max-w-[calc(100vw-1.5rem)] rounded-full shadow-sm backdrop-blur"}`}>
            {t('demo.banner')}
        </div>
    );
}

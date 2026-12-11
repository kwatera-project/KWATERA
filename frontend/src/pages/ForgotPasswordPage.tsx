import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { forgotPassword } from "../api/authApi";
import { IS_DEMO_MODE } from "../api/apiConfig";
import { DEMO_PASSWORD_RESET_TOKEN } from "../demo/demoConfig";

export default function ForgotPasswordPage() {
    const { t } = useTranslation();
    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);
    const [submitted, setSubmitted] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            await forgotPassword(email);
            if (!IS_DEMO_MODE) toast.success(t("forgotPassword.successMessage"));
            setSubmitted(true);
        } catch {
            toast.error(t("forgotPassword.errorMessage"));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="h-screen w-full flex flex-col bg-white">
            <header className="flex-none bg-white border-b border-gray-100 px-8 py-9 flex items-center justify-between z-50 shadow-sm">
            </header>

            <div className="flex-1 w-full grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
                <div className="lg:col-span-5 flex flex-col justify-center items-center overflow-y-auto p-4">
                    <div className="w-full max-w-md bg-white border border-gray-100 rounded-2xl shadow-xl p-8 sm:p-10 space-y-6">
                        <div className="text-center space-y-2">
                            <h1 className="text-2xl font-bold text-gray-900">{t("forgotPassword.title")}</h1>
                            <p className="text-sm text-gray-500">{t(IS_DEMO_MODE ? "demo.passwordRequestHint" : "forgotPassword.subtitle")}</p>
                        </div>

                        {submitted ? (
                            <div className="space-y-6">
                                <div className="p-6 rounded-xl bg-[#42211D]/5 border border-[#DACDCA] flex flex-col items-center gap-3 text-center">
                                    <div className="w-12 h-12 rounded-full bg-[#42211D]/10 flex items-center justify-center">
                                        <svg className="w-6 h-6 text-[#42211D]" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
                                        </svg>
                                    </div>
                                    <p role="status" className="text-sm font-semibold text-gray-800">
                                        {t(IS_DEMO_MODE ? "demo.passwordEmail" : "forgotPassword.successMessage")}
                                    </p>
                                    {IS_DEMO_MODE && (
                                        <Link to={`/reset-password?token=${DEMO_PASSWORD_RESET_TOKEN}`} className="font-bold text-[#42211D] underline">
                                            {t("demo.openPasswordLink")}
                                        </Link>
                                    )}
                                </div>
                                <div className="text-center">
                                    <Link to="/login" className="text-[#42211D] font-bold hover:underline">
                                        {t("forgotPassword.backToLogin")}
                                    </Link>
                                </div>
                            </div>
                        ) : (
                            <form onSubmit={handleSubmit} className="space-y-4">
                                <div className="space-y-1.5">
                                    <label className="block text-sm font-medium text-gray-700">{t("forgotPassword.emailLabel")}</label>
                                    <input
                                        type="email"
                                        placeholder={t("forgotPassword.emailPlaceholder")}
                                        className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#42211D] focus:border-[#42211D] outline-none transition"
                                        value={email}
                                        onChange={e => setEmail(e.target.value)}
                                        required
                                        disabled={loading}
                                    />
                                </div>

                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full py-3 bg-[#42211D] text-white font-bold rounded-lg hover:opacity-90 transition shadow-sm disabled:opacity-50"
                                >
                                    {t("forgotPassword.submit")}
                                </button>

                                <div className="text-center">
                                    <Link to="/login" className="text-[#42211D] font-bold hover:underline">
                                        {t("forgotPassword.backToLogin")}
                                    </Link>
                                </div>
                            </form>
                        )}
                    </div>
                </div>

                <div className="hidden lg:block lg:col-span-7 relative overflow-hidden">
                    <img
                        src="https://images.pexels.com/photos/5364965/pexels-photo-5364965.jpeg"
                        alt={t("login.imageAlt")}
                        className="w-full h-full object-cover"
                    />
                </div>
            </div>
        </div>
    );
}

import { PlanKey } from "./plans";

export type SubscriptionStatus =
    | "trialing"
    | "trial_expired"
    | "active"
    | "past_due"
    | "cancelled";

export type CompanySubscriptionState = {
    plan_key: PlanKey;
    subscription_status: SubscriptionStatus | string | null;
    trial_started_at?: string | null;
    trial_ends_at?: string | null;
    subscription_started_at?: string | null;
    subscription_ends_at?: string | null;
};

export function isTrialExpired(company: CompanySubscriptionState | null | undefined) {
    if (!company) return false;

    if (company.subscription_status === "trial_expired") {
        return true;
    }

    if (company.plan_key !== "starter") {
        return false;
    }

    if (!company.trial_ends_at) {
        return false;
    }

    return new Date(company.trial_ends_at).getTime() < Date.now();
}

export function isSubscriptionActive(company: CompanySubscriptionState | null | undefined) {
    if (!company) return false;

    if (company.subscription_status === "active") {
        return true;
    }

    if (company.subscription_status === "trialing" && !isTrialExpired(company)) {
        return true;
    }

    return false;
}

export function canCreateNewRecords(company: CompanySubscriptionState | null | undefined) {
    // ManosRemotas currently does not enforce plan/trial blocking for customer operations.
    // Subscription status can still be displayed in settings/platform views, but it must not
    // prevent customers from creating operational records such as Work Orders.
    return true;
}

export function getSubscriptionStatusLabel(status: string | null | undefined) {
    if (status === "trialing") return "Trialing";
    if (status === "trial_expired") return "Trial expired";
    if (status === "active") return "Active";
    if (status === "past_due") return "Past due";
    if (status === "cancelled") return "Cancelled";

    return "Unknown";
}

export function getTrialDaysRemaining(trialEndsAt: string | null | undefined) {
    if (!trialEndsAt) return null;

    const end = new Date(trialEndsAt).getTime();
    const diffMs = end - Date.now();

    return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

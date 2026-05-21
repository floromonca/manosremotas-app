import { NextResponse } from "next/server";
import { createServerSupabase } from "../../../../lib/supabase/server";
import { supabaseAdmin } from "../../../../lib/supabaseAdmin";

const SUPER_ADMIN_EMAILS = ["floromonca@gmail.com"];

type CompanyRow = {
    company_id: string;
    company_name: string | null;
    created_by: string | null;
    created_at: string | null;
    status: string | null;
    plan_key: string | null;
    subscription_status: string | null;
};

function getAuthDisplayName(user: any) {
    const metadata = user?.user_metadata ?? {};

    return (
        metadata.full_name ??
        metadata.name ??
        metadata.display_name ??
        null
    );
}

export async function GET() {
    try {
        const supabase = await createServerSupabase();

        const {
            data: { user },
            error: userErr,
        } = await supabase.auth.getUser();

        if (userErr) {
            return NextResponse.json(
                { error: userErr.message || "Unauthorized" },
                { status: 401 },
            );
        }

        if (!user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const email = user.email?.toLowerCase() ?? "";
        const isSuperAdmin = SUPER_ADMIN_EMAILS.includes(email);

        if (!isSuperAdmin) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }

        const { data, error } = await supabaseAdmin
            .from("companies")
            .select(
                `
                company_id,
                company_name,
                created_by,
                created_at,
                status,
                plan_key,
                subscription_status
            `,
            )
            .order("created_at", { ascending: false });

        if (error) {
            return NextResponse.json(
                { error: error.message || "Could not load companies" },
                { status: 500 },
            );
        }

        const companies = (data ?? []) as CompanyRow[];

        const creatorIds = Array.from(
            new Set(
                companies
                    .map((company) => company.created_by)
                    .filter((value): value is string => Boolean(value)),
            ),
        );

        const authUsersById = new Map<
            string,
            {
                email: string | null;
                name: string | null;
            }
        >();

        await Promise.all(
            creatorIds.map(async (creatorId) => {
                const { data: authData, error: authError } =
                    await supabaseAdmin.auth.admin.getUserById(creatorId);

                if (authError || !authData?.user) {
                    authUsersById.set(creatorId, {
                        email: null,
                        name: null,
                    });
                    return;
                }

                authUsersById.set(creatorId, {
                    email: authData.user.email ?? null,
                    name: getAuthDisplayName(authData.user),
                });
            }),
        );

        const enrichedCompanies = companies.map((company) => {
            const creator = company.created_by
                ? authUsersById.get(company.created_by)
                : null;

            return {
                ...company,
                created_by_email: creator?.email ?? null,
                created_by_name: creator?.name ?? null,
            };
        });

        return NextResponse.json({ companies: enrichedCompanies }, { status: 200 });
    } catch (e: any) {
        return NextResponse.json(
            { error: e?.message ?? "Unexpected error" },
            { status: 500 },
        );
    }
}
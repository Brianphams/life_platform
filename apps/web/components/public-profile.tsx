import { cache } from "react";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { jsonLd } from "@talentflow/contracts";
import { site } from "../lib/seo";
import {
  PublicProfileView,
  type PublicProfileData,
} from "./public-profile-view";

export const fetchPublicProfile = cache(
  async (slug: string): Promise<PublicProfileData | null> => {
    const origin = process.env.PUBLIC_API_ORIGIN || "http://127.0.0.1:3001";
    const cookieHeader = (await cookies()).toString();
    const response = await fetch(
      `${origin}/api/v1/social/profile/${encodeURIComponent(slug)}`,
      {
        cache: "no-store",
        headers: cookieHeader ? { cookie: cookieHeader } : {},
      },
    ).catch(() => null);
    if (!response?.ok) return null;
    const person = (await response.json()) as PublicProfileData;
    return person?.profile ? person : null;
  },
);

export async function PublicProfile({ slug }: { slug: string }) {
  const person = await fetchPublicProfile(slug);
  if (!person) notFound();
  const handle = person.username || person.profile.publicSlug || slug;
  const { origin } = site();
  const profileUrl = `${origin}/u/${encodeURIComponent(handle)}`;
  const profileSchema = {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url: profileUrl,
    mainEntity: {
      "@type": "Person",
      name: person.profile.fullName,
      alternateName: `@${handle}`,
      ...(person.profile.headline ? { jobTitle: person.profile.headline } : {}),
      ...(person.profile.about ? { description: person.profile.about } : {}),
      ...(person.profile.location
        ? {
            address: {
              "@type": "PostalAddress",
              addressLocality: person.profile.location,
            },
          }
        : {}),
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(profileSchema) }}
      />
      <PublicProfileView person={person} handle={handle} />
    </>
  );
}

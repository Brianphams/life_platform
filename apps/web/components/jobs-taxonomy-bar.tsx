"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Subdomain = { id: string; code: string; name: string };
type Domain = {
  id: string;
  code: string;
  name: string;
  shortLabel?: string | null;
  subdomains: Subdomain[];
};

export function JobsTaxonomyBar({
  q = "",
  location = "",
  domainId = "",
  subdomainId = "",
}: {
  q?: string;
  location?: string;
  domainId?: string;
  subdomainId?: string;
}) {
  const router = useRouter();
  const [domains, setDomains] = useState<Domain[]>([]);
  const [optimisticDomain, setOptimisticDomain] = useState(domainId);
  const [optimisticSubdomain, setOptimisticSubdomain] = useState(subdomainId);

  useEffect(() => {
    setOptimisticDomain(domainId);
  }, [domainId]);

  useEffect(() => {
    setOptimisticSubdomain(subdomainId);
  }, [subdomainId]);

  useEffect(() => {
    fetch("/api/v1/taxonomy/domains", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setDomains(data);
      })
      .catch(() => {});
  }, []);

  function navigate(next: { domainId?: string; subdomainId?: string }) {
    const d = next.domainId !== undefined ? next.domainId : optimisticDomain;
    const s = next.subdomainId !== undefined ? next.subdomainId : optimisticSubdomain;
    setOptimisticDomain(d);
    setOptimisticSubdomain(s);
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (location) sp.set("location", location);
    if (d) sp.set("domainId", d);
    if (s) sp.set("subdomainId", s);
    router.push(`/jobs${sp.size ? `?${sp.toString()}` : ""}`);
  }

  const activeDomain = domains.find((d) => d.id === optimisticDomain) || null;

  return (
    <div className="jobs-taxonomy-bar" role="region" aria-label="Lọc theo lĩnh vực và chuyên môn">
      <div className="jobs-taxonomy-row">
        <button
          type="button"
          className={`jobs-tax-chip ${!optimisticDomain ? "is-active" : ""}`}
          aria-pressed={!optimisticDomain}
          onClick={() => navigate({ domainId: "", subdomainId: "" })}
        >
          Tất cả lĩnh vực
        </button>
        {domains.map((dom) => {
          const isActive = optimisticDomain === dom.id;
          return (
            <button
              key={dom.id}
              type="button"
              className={`jobs-tax-chip ${isActive ? "is-active" : ""}`}
              aria-pressed={isActive}
              onClick={() =>
                navigate({
                  domainId: isActive ? "" : dom.id,
                  subdomainId: "",
                })
              }
            >
              {isActive && <span className="jobs-tax-check" aria-hidden="true">✓</span>}
              {dom.shortLabel || dom.name}
            </button>
          );
        })}
      </div>

      {activeDomain && activeDomain.subdomains.length > 0 && (
        <div className="jobs-subtaxonomy-box">
          <span className="jobs-subtaxonomy-label">
            Chuyên môn {activeDomain.shortLabel || activeDomain.name}:
          </span>
          <button
            type="button"
            className={`jobs-subtax-chip ${!optimisticSubdomain ? "is-active" : ""}`}
            aria-pressed={!optimisticSubdomain}
            onClick={() => navigate({ subdomainId: "" })}
          >
            {!optimisticSubdomain && <span className="jobs-tax-check" aria-hidden="true">✓</span>}
            Tất cả
          </button>
          {activeDomain.subdomains.map((sub) => {
            const isSubActive = optimisticSubdomain === sub.id;
            return (
              <button
                key={sub.id}
                type="button"
                className={`jobs-subtax-chip ${isSubActive ? "is-active" : ""}`}
                aria-pressed={isSubActive}
                onClick={() =>
                  navigate({ subdomainId: isSubActive ? "" : sub.id })
                }
              >
                {isSubActive && <span className="jobs-tax-check" aria-hidden="true">✓</span>}
                {sub.name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

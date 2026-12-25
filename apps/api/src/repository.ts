import { type Pool, type RowDataPacket } from "mysql2/promise";
import {
  closeSharedMysqlPool,
  getSharedMysqlPool,
  normalizeSqlUtc,
} from "./db-config.js";
import {
  publicCompany,
  publicJob,
  pageOf,
  type JobQuery,
  type Job,
  type Company,
  type Page,
  type RecordData,
} from "@talentflow/contracts";
export interface PublicRepository {
  jobs(query: JobQuery): Promise<Page<Job>>;
  job(id: string): Promise<Job | null>;
  company(id: string): Promise<Company | null>;
  companies(query: JobQuery): Promise<Page<Company>>;
  ready(): Promise<void>;
  close(): Promise<void>;
}
const active =
  "j.status='ACTIVE' AND COALESCE(j.scam_confirmed,0)=0 AND j.published_at IS NOT NULL AND j.published_at<=UTC_TIMESTAMP(3) AND (j.expires_at IS NULL OR j.expires_at>UTC_TIMESTAMP(3))";
const columns = `j.id,j.title,j.description,j.job_type,j.level,j.is_remote,j.is_urgent,j.min_salary,j.max_salary,j.salary_currency,j.location,j.required_skills,j.media_urls,j.published_at,j.expires_at,j.status,j.domain_id,j.subdomain_id,j.authenticity_score,j.soft_warning_note,
 c.id AS c_id,c.name AS c_name,c.description AS c_description,c.industry AS c_industry,c.address AS c_address,c.website AS c_website,c.logo_url AS c_logo_url,c.is_verified AS c_is_verified,c.verification_tier AS c_verification_tier,c.verified_domain AS c_verified_domain,c.size_range AS c_size_range,
 (SELECT ac.id FROM ad_campaigns ac WHERE ac.target_job_id=j.id AND ac.kind='BOOST_JOB' AND ac.status='ACTIVE' AND (ac.start_at IS NULL OR ac.start_at<=UTC_TIMESTAMP(3)) AND (ac.end_at IS NULL OR ac.end_at>=UTC_TIMESTAMP(3)) ORDER BY (ac.delivery_mode='MANUAL_HOT') DESC, ac.pinned_priority DESC, ac.manual_hot_score DESC LIMIT 1) AS ad_campaign_id,
 (SELECT ac.delivery_mode FROM ad_campaigns ac WHERE ac.target_job_id=j.id AND ac.kind='BOOST_JOB' AND ac.status='ACTIVE' AND (ac.start_at IS NULL OR ac.start_at<=UTC_TIMESTAMP(3)) AND (ac.end_at IS NULL OR ac.end_at>=UTC_TIMESTAMP(3)) ORDER BY (ac.delivery_mode='MANUAL_HOT') DESC, ac.pinned_priority DESC, ac.manual_hot_score DESC LIMIT 1) AS ad_delivery_mode,
 (SELECT ac.pinned_priority FROM ad_campaigns ac WHERE ac.target_job_id=j.id AND ac.kind='BOOST_JOB' AND ac.status='ACTIVE' AND (ac.start_at IS NULL OR ac.start_at<=UTC_TIMESTAMP(3)) AND (ac.end_at IS NULL OR ac.end_at>=UTC_TIMESTAMP(3)) ORDER BY (ac.delivery_mode='MANUAL_HOT') DESC, ac.pinned_priority DESC, ac.manual_hot_score DESC LIMIT 1) AS ad_pinned_priority,
 (SELECT ac.manual_hot_score FROM ad_campaigns ac WHERE ac.target_job_id=j.id AND ac.kind='BOOST_JOB' AND ac.status='ACTIVE' AND (ac.start_at IS NULL OR ac.start_at<=UTC_TIMESTAMP(3)) AND (ac.end_at IS NULL OR ac.end_at>=UTC_TIMESTAMP(3)) ORDER BY (ac.delivery_mode='MANUAL_HOT') DESC, ac.pinned_priority DESC, ac.manual_hot_score DESC LIMIT 1) AS ad_manual_hot_score`;
const companyColumns = "id,name,description,industry,address,website,logo_url,is_verified,verification_tier,verified_domain,size_range";
function mapJob(row: RecordData): Job {
  const company = publicCompany({
    id: row.c_id,
    name: row.c_name,
    description: row.c_description,
    industry: row.c_industry,
    address: row.c_address,
    website: row.c_website,
    logo_url: row.c_logo_url,
    is_verified: row.c_is_verified,
    verification_tier: row.c_verification_tier,
    verified_domain: row.c_verified_domain,
    size_range: row.c_size_range,
  });
  return publicJob(
    {
      ...row,
      published_at: normalizeSqlUtc(row.published_at),
      expires_at: normalizeSqlUtc(row.expires_at),
    },
    company,
  );
}
export class MysqlPublicRepository implements PublicRepository {
  private pool?: Pool;
  private usesSharedPool = false;
  private db(): Pool {
    if (!this.pool) {
      this.pool = getSharedMysqlPool();
      this.usesSharedPool = true;
    }
    return this.pool;
  }
  private async rows(
    sql: string,
    params: string[] = [],
  ): Promise<RowDataPacket[]> {
    const [rows] = await this.db().execute<RowDataPacket[]>(sql, params);
    return rows;
  }
  async ready() {
    await this.rows("SELECT 1");
  }
  async close() {
    if (this.usesSharedPool) {
      this.pool = undefined;
      this.usesSharedPool = false;
      await closeSharedMysqlPool();
    } else {
      await this.pool?.end();
      this.pool = undefined;
    }
  }
  async onModuleDestroy() {
    await this.close();
  }
  async jobs(query: JobQuery): Promise<Page<Job>> {
    const where = [active],
      params: string[] = [];
    const like = (text: string) => `%${text.replace(/[=%_]/g, "=$&")}%`;
    if (query.q) {
      where.push(
        "(j.title LIKE ? ESCAPE '=' OR j.description LIKE ? ESCAPE '=')",
      );
      params.push(like(query.q), like(query.q));
    }
    if (query.location) {
      where.push("j.location LIKE ? ESCAPE '='");
      params.push(like(query.location));
    }
    if (query.companyId) {
      where.push("j.company_id=?");
      params.push(query.companyId);
    }
    if (query.domainId) {
      where.push("j.domain_id=?");
      params.push(query.domainId);
    }
    if (query.subdomainId) {
      where.push("j.subdomain_id=?");
      params.push(query.subdomainId);
    }
    // Public /jobs feed defaults to verified companies only (Business Verified / Domain Verified)
    if (!query.companyId) {
      where.push("(c.is_verified=1 OR c.verification_tier IN ('DOMAIN_VERIFIED','BUSINESS_VERIFIED'))");
    }
    const from = `FROM jobs j JOIN companies c ON c.id=j.company_id WHERE ${where.join(" AND ")}`;
    const count = await this.rows(`SELECT COUNT(*) AS total ${from}`, params);
    const rows = await this.rows(
      `SELECT ${columns} ${from} ORDER BY (ad_delivery_mode='MANUAL_HOT' OR COALESCE(ad_pinned_priority,0)>0) DESC, (ad_campaign_id IS NOT NULL) DESC, COALESCE(ad_manual_hot_score,0) DESC, j.published_at DESC,j.id DESC LIMIT ${query.limit} OFFSET ${(query.page - 1) * query.limit}`,
      params,
    );
    return pageOf(rows.map(mapJob), Number(count[0].total), query);
  }
  async job(id: string): Promise<Job | null> {
    const rows = await this.rows(
      `SELECT ${columns} FROM jobs j JOIN companies c ON c.id=j.company_id WHERE j.id=? AND j.status='ACTIVE' AND COALESCE(j.scam_confirmed,0)=0 AND j.published_at IS NOT NULL AND j.published_at<=UTC_TIMESTAMP(3)`,
      [id],
    );
    return rows[0] ? mapJob(rows[0]) : null;
  }
  async company(id: string): Promise<Company | null> {
    const rows = await this.rows(
      `SELECT ${companyColumns} FROM companies WHERE id=?`,
      [id],
    );
    return rows[0] ? publicCompany(rows[0]) : null;
  }
  async companies(query: JobQuery): Promise<Page<Company>> {
    const where = "WHERE CHAR_LENGTH(TRIM(COALESCE(description,'')))>=20";
    const count = await this.rows(
      `SELECT COUNT(*) AS total FROM companies ${where}`,
    );
    const rows = await this.rows(
      `SELECT ${companyColumns} FROM companies ${where} ORDER BY id LIMIT ${query.limit} OFFSET ${(query.page - 1) * query.limit}`,
    );
    return pageOf(rows.map(publicCompany), Number(count[0].total), query);
  }
}

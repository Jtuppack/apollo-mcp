import { request } from "undici";

export class ApolloClient {
  #apiKey;
  #baseUrl;

  constructor({ apiKey, baseUrl }) {
    this.#apiKey = apiKey;
    this.#baseUrl = baseUrl ?? "https://api.apollo.io/api/v1";
  }

  // ── HTTP helpers ──────────────────────────────────────────────

  async #post(path, body) {
    const url = `${this.#baseUrl}${path}`;
    const res = await request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.#apiKey,
      },
      body: JSON.stringify(body),
    });

    if (res.statusCode === 401)
      throw new Error("Unauthorized: invalid or missing APOLLO_API_KEY");
    if (res.statusCode === 429) {
      const retry = res.headers["retry-after"];
      throw new Error(
        `Rate limited by Apollo (429).${retry ? ` Retry after ${retry}s.` : ""}`
      );
    }
    if (res.statusCode >= 400) {
      const text = await res.body.text();
      throw new Error(`Apollo error ${res.statusCode}: ${text}`);
    }
    return res.body.json();
  }

  async #get(path) {
    const url = `${this.#baseUrl}${path}`;
    const res = await request(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.#apiKey,
      },
    });

    if (res.statusCode === 401)
      throw new Error("Unauthorized: invalid or missing APOLLO_API_KEY");
    if (res.statusCode === 429) {
      const retry = res.headers["retry-after"];
      throw new Error(
        `Rate limited by Apollo (429).${retry ? ` Retry after ${retry}s.` : ""}`
      );
    }
    if (res.statusCode >= 400) {
      const text = await res.body.text();
      throw new Error(`Apollo error ${res.statusCode}: ${text}`);
    }
    return res.body.json();
  }

  // ── People ────────────────────────────────────────────────────

  searchPeople(params) {
    return this.#post("/mixed_people/api_search", params);
  }

  matchPerson(params) {
    const qs = new URLSearchParams({
      reveal_personal_emails: "false",
      reveal_phone_number: "false",
    });
    return this.#post(`/people/match?${qs}`, params);
  }

  bulkEnrichPeople(params) {
    const qs = new URLSearchParams({
      reveal_personal_emails: "false",
      reveal_phone_number: "false",
    });
    return this.#post(`/people/bulk_match?${qs}`, params);
  }

  // ── Companies / Organizations ─────────────────────────────────

  searchCompanies(params) {
    return this.#post("/mixed_companies/search", params);
  }

  matchCompany(params) {
    return this.#post("/organizations/enrich", params);
  }

  bulkEnrichOrganizations(params) {
    return this.#post("/organizations/bulk_enrich", params);
  }

  getOrganizationJobPostings(orgId) {
    return this.#get(`/organizations/${orgId}/job_postings`);
  }

  getCompleteOrganizationInfo(orgId) {
    return this.#get(`/organizations/${orgId}`);
  }

  // ── News ──────────────────────────────────────────────────────

  searchNewsArticles(params) {
    return this.#post("/news_articles/search", params);
  }
}

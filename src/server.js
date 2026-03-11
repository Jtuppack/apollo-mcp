#!/usr/bin/env node

import "dotenv/config";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { ApolloClient } from "./apollo-client.js";

// ── Config ──────────────────────────────────────────────────────

const apiKey = process.env.APOLLO_API_KEY;
if (!apiKey) {
  console.error("APOLLO_API_KEY is required (set via env or .env file).");
  process.exit(1);
}

const apollo = new ApolloClient({
  apiKey,
  baseUrl: process.env.APOLLO_BASE_URL,
});

const server = new McpServer({
  name: "apollo-mcp",
  version: "1.0.0",
});

// ── Helpers ─────────────────────────────────────────────────────

/** Wrap a tool handler so errors come back as MCP error content. */
function withErrorHandling(toolName, fn) {
  return async (args) => {
    try {
      return await fn(args);
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error in ${toolName}: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
        isError: true,
      };
    }
  };
}

/** Return a JSON text content block. */
function jsonContent(data) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

// ── Tool: Search People ─────────────────────────────────────────

server.registerTool(
  "apollo_search_people",
  {
    title: "Search People",
    description:
      "Search for people in Apollo with advanced filtering options. " +
      "Use filters to target specific roles, locations, seniority levels, and companies.",
    inputSchema: {
      query: z
        .string()
        .optional()
        .describe("Search query for names, titles, or keywords"),
      filters: z
        .object({
          locations: z
            .array(z.string())
            .optional()
            .describe("Person locations (cities, states, countries)"),
          seniority: z
            .array(z.string())
            .optional()
            .describe("Seniority levels (e.g., ['C-Level', 'VP', 'Director'])"),
          titles: z
            .array(z.string())
            .optional()
            .describe("Job titles (e.g., ['CEO', 'CTO', 'Sales Manager'])"),
          departments: z
            .array(z.string())
            .optional()
            .describe(
              "Departments (e.g., ['Engineering', 'Sales', 'Marketing'])"
            ),
          company_domains: z
            .array(z.string())
            .optional()
            .describe(
              "Company domains (e.g., ['google.com', 'microsoft.com'])"
            ),
          company_names: z
            .array(z.string())
            .optional()
            .describe("Company names"),
          industries: z
            .array(z.string())
            .optional()
            .describe(
              "Industries (e.g., ['Software', 'Healthcare', 'Finance'])"
            ),
          technologies: z
            .array(z.string())
            .optional()
            .describe(
              "Technologies they use (e.g., ['python', 'react', 'salesforce'])"
            ),
          years_of_experience: z
            .array(z.string())
            .optional()
            .describe("Experience ranges (e.g., ['1-3', '4-6', '7-10'])"),
          education_degrees: z
            .array(z.string())
            .optional()
            .describe("Education degrees (e.g., ['MBA', 'PhD', 'Bachelor'])"),
          education_schools: z
            .array(z.string())
            .optional()
            .describe("Education institutions"),
        })
        .optional()
        .describe("Advanced filtering options for targeting specific people"),
      page: z.number().optional().describe("Page number (default: 1)"),
      per_page: z
        .number()
        .optional()
        .describe("Results per page (1-200, default: 25)"),
    },
  },
  withErrorHandling("apollo_search_people", async (args) => {
    const body = {};

    if (args.query) body.q = args.query;
    if (args.page) body.page = args.page;
    if (args.per_page) body.per_page = args.per_page;

    // Map friendly filter names → Apollo API parameter names
    if (args.filters) {
      const f = args.filters;
      if (f.titles) body.person_titles = f.titles;
      if (f.seniority) body.person_seniorities = f.seniority;
      if (f.locations) body.person_locations = f.locations;
      if (f.departments) body.organization_departments = f.departments;
      if (f.company_names) body.organization_names = f.company_names;
      if (f.industries) body.organization_industry_tag_ids = f.industries;
      if (f.technologies)
        body.currently_using_any_of_technology_uids = f.technologies;

      // Apollo expects a comma-separated string, not an array
      if (f.company_domains)
        body.q_organization_domains = f.company_domains.join(",");
    }

    const result = await apollo.searchPeople(body);

    // Simplify response — keep the fields that matter
    const people =
      result.people?.map((p) => {
        const person = {
          id: p.id,
          first_name: p.first_name,
          last_name: p.last_name,
          name: p.name,
          title: p.title,
          email: p.email,
          linkedin_url: p.linkedin_url,
          seniority: p.seniority,
          city: p.city,
          state: p.state,
          country: p.country,
          organization: p.organization
            ? {
                name: p.organization.name,
                primary_domain: p.organization.primary_domain,
                website_url: p.organization.website_url,
                estimated_num_employees:
                  p.organization.estimated_num_employees,
              }
            : undefined,
        };
        if (p.phone_numbers?.length) person.phone_numbers = p.phone_numbers;
        return person;
      }) ?? [];

    return jsonContent({
      total_results: result.pagination?.total_entries ?? 0,
      page: result.pagination?.page ?? 1,
      per_page: result.pagination?.per_page ?? 25,
      people,
    });
  })
);

// ── Tool: Search Companies ──────────────────────────────────────

server.registerTool(
  "apollo_search_companies",
  {
    title: "Search Companies",
    description:
      "Search for companies/organizations in Apollo with comprehensive filtering options. " +
      "Use filters to target specific company types, locations, sizes, and industries.",
    inputSchema: {
      query: z
        .string()
        .optional()
        .describe(
          "Search query for company names, industries, or keywords"
        ),
      filters: z
        .object({
          organization_num_employees_ranges: z
            .array(z.string())
            .optional()
            .describe(
              "Employee count ranges in comma format (e.g., ['11,20', '21,50']). Very restrictive — may return 0 results if too narrow."
            ),
          organization_locations: z
            .array(z.string())
            .optional()
            .describe(
              "Company locations (cities, states, countries). Most effective filter for narrowing results."
            ),
          organization_not_locations: z
            .array(z.string())
            .optional()
            .describe("Exclude companies from specific locations"),
          q_organization_keyword_tags: z
            .array(z.string())
            .optional()
            .describe(
              "Industry keywords for filtering (e.g., ['edtech', 'saas', 'fintech']). Essential for industry targeting."
            ),
          q_organization_name: z
            .string()
            .optional()
            .describe("Specific company name filter"),
          currently_using_any_of_technology_uids: z
            .array(z.string())
            .optional()
            .describe(
              "Technologies companies use (e.g., ['salesforce', 'aws', 'react'])"
            ),
          revenue_range: z
            .object({
              min: z.number().optional(),
              max: z.number().optional(),
            })
            .optional()
            .describe("Revenue range in dollars (no commas/symbols)"),
          latest_funding_amount_range: z
            .object({
              min: z.number().optional(),
              max: z.number().optional(),
            })
            .optional()
            .describe("Latest funding round amount range"),
          total_funding_range: z
            .object({
              min: z.number().optional(),
              max: z.number().optional(),
            })
            .optional()
            .describe("Total funding amount range"),
          q_organization_job_titles: z
            .array(z.string())
            .optional()
            .describe("Job titles in active postings"),
          organization_job_locations: z
            .array(z.string())
            .optional()
            .describe("Job posting locations"),
          organization_num_jobs_range: z
            .object({
              min: z.number().optional(),
              max: z.number().optional(),
            })
            .optional()
            .describe("Number of active job postings range"),
        })
        .optional()
        .describe(
          "Advanced filtering options. Start with location + keywords for best results."
        ),
      page: z.number().optional().describe("Page number (default: 1)"),
      per_page: z
        .number()
        .optional()
        .describe("Results per page (1-200, default: 25)"),
    },
  },
  withErrorHandling("apollo_search_companies", async (args) => {
    const body = {};

    if (args.query) body.q = args.query;
    if (args.page) body.page = args.page;
    if (args.per_page) body.per_page = args.per_page;

    if (args.filters) {
      const f = args.filters;

      // Employee ranges — normalise "11-20" → "11,20"
      if (f.organization_num_employees_ranges) {
        body.organization_num_employees_ranges =
          f.organization_num_employees_ranges.map((r) =>
            r.includes("-") ? r.replace("-", ",") : r
          );
      }

      // Pass-through filters
      const passThrough = [
        "organization_locations",
        "organization_not_locations",
        "q_organization_keyword_tags",
        "q_organization_name",
        "currently_using_any_of_technology_uids",
        "q_organization_job_titles",
        "organization_job_locations",
      ];
      for (const key of passThrough) {
        if (f[key]) body[key] = f[key];
      }

      // Range filters
      const ranges = [
        "revenue_range",
        "latest_funding_amount_range",
        "total_funding_range",
        "organization_num_jobs_range",
      ];
      for (const key of ranges) {
        if (f[key]) body[key] = { ...f[key] };
      }
    }

    const result = await apollo.searchCompanies(body);

    const companies =
      result.organizations?.map((c) => ({
        id: c.id,
        name: c.name,
        website: c.website_url,
        industry: c.industry,
        employee_count: c.employee_count,
        location:
          c.raw_address ||
          [c.city, c.state, c.country].filter(Boolean).join(", "),
        linkedin_url: c.linkedin_url,
        founded_year: c.founded_year,
        phone: c.phone,
        revenue: c.organization_revenue_printed,
        market_cap: c.market_cap,
      })) ?? [];

    return jsonContent({
      total_results: result.pagination?.total_entries ?? 0,
      page: result.pagination?.page ?? 1,
      per_page: result.pagination?.per_page ?? 25,
      companies,
    });
  })
);

// ── Tool: Enrich Person ─────────────────────────────────────────

server.registerTool(
  "apollo_enrich_person",
  {
    title: "Enrich Person",
    description:
      "Enrich a person by email, linkedin_url, or name+company using Apollo match.",
    inputSchema: {
      id: z
        .string()
        .optional()
        .describe("Apollo person ID to look up directly"),
      email: z.string().email().optional(),
      linkedin_url: z.string().url().optional(),
      name: z.string().optional(),
      company: z.string().optional(),
    },
  },
  withErrorHandling("apollo_enrich_person", async (args) => {
    const json = await apollo.matchPerson({ ...args });
    return jsonContent(json);
  })
);

// ── Tool: Enrich Company ────────────────────────────────────────

server.registerTool(
  "apollo_enrich_company",
  {
    title: "Enrich Company",
    description:
      "Enrich a company/organization by domain or name using Apollo match.",
    inputSchema: {
      domain: z.string().optional(),
      name: z.string().optional(),
    },
  },
  withErrorHandling("apollo_enrich_company", async (args) => {
    const json = await apollo.matchCompany({ ...args });
    return jsonContent(json);
  })
);

// ── Tool: Bulk Enrich People ────────────────────────────────────

server.registerTool(
  "apollo_bulk_enrich_people",
  {
    title: "Bulk Enrich People",
    description:
      "Bulk enrich multiple people using Apollo match. Provide an array of people with email, linkedin_url, name, or company.",
    inputSchema: {
      people: z.array(
        z.object({
          email: z.string().email().optional(),
          linkedin_url: z.string().url().optional(),
          name: z.string().optional(),
          company: z.string().optional(),
        })
      ),
    },
  },
  withErrorHandling("apollo_bulk_enrich_people", async (args) => {
    const json = await apollo.bulkEnrichPeople(args);
    return jsonContent(json);
  })
);

// ── Tool: Bulk Enrich Organizations ─────────────────────────────

server.registerTool(
  "apollo_bulk_enrich_organizations",
  {
    title: "Bulk Enrich Organizations",
    description:
      "Bulk enrich multiple organizations using Apollo match. Provide an array of organizations with domain or name.",
    inputSchema: {
      organizations: z.array(
        z.object({
          domain: z.string().optional(),
          name: z.string().optional(),
        })
      ),
    },
  },
  withErrorHandling("apollo_bulk_enrich_organizations", async (args) => {
    const json = await apollo.bulkEnrichOrganizations(args);
    return jsonContent(json);
  })
);

// ── Tool: Organization Job Postings ─────────────────────────────

server.registerTool(
  "apollo_get_organization_job_postings",
  {
    title: "Get Organization Job Postings",
    description:
      "Get job postings for a specific organization by organization ID.",
    inputSchema: {
      organization_id: z
        .string()
        .describe("The Apollo organization ID"),
    },
  },
  withErrorHandling(
    "apollo_get_organization_job_postings",
    async (args) => {
      const json = await apollo.getOrganizationJobPostings(
        args.organization_id
      );
      return jsonContent(json);
    }
  )
);

// ── Tool: Complete Organization Info ────────────────────────────

server.registerTool(
  "apollo_get_complete_organization_info",
  {
    title: "Get Complete Organization Info",
    description:
      "Get complete information for a specific organization by organization ID.",
    inputSchema: {
      organization_id: z
        .string()
        .describe("The Apollo organization ID"),
    },
  },
  withErrorHandling(
    "apollo_get_complete_organization_info",
    async (args) => {
      const json = await apollo.getCompleteOrganizationInfo(
        args.organization_id
      );
      return jsonContent(json);
    }
  )
);

// ── Tool: Search News Articles ──────────────────────────────────

server.registerTool(
  "apollo_search_news_articles",
  {
    title: "Search News Articles",
    description:
      "Search for news articles related to companies in Apollo. " +
      "Supports 'query', 'filters', pagination.",
    inputSchema: {
      query: z.string().optional(),
      filters: z.record(z.string(), z.any()).optional(),
      page: z.number().optional(),
      per_page: z.number().optional(),
    },
  },
  withErrorHandling("apollo_search_news_articles", async (args) => {
    const body = {};
    if (args.query) body.q = args.query;
    if (args.filters) Object.assign(body, args.filters);
    if (args.page) body.page = args.page;
    if (args.per_page) body.per_page = args.per_page;

    const json = await apollo.searchNewsArticles(body);
    return jsonContent(json);
  })
);

// ── Start ───────────────────────────────────────────────────────

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Apollo MCP server running");
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});

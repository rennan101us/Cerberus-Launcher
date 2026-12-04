import { logger } from "../../logger";
import { GofileUnexpectedResponseError } from "../gofile-errors";
import { GofileApiLayer2 } from "./gofile-layer-2";
import { GofileContentsResponse, GofileContentMetadata, RATE_LIMIT_MESSAGE } from "./gofile-shared";

export class GofileApiLayer3 extends GofileApiLayer2 {
  protected static accessErrorMessage(
    data: GofileContentsResponse,
    contentId: string
  ) {
    if (data.password === true) {
      if (data.passwordStatus === "passwordRequired") {
        return `Content ${contentId} is password protected.`;
      }

      if (data.passwordStatus === "passwordWrong") {
        return `Password for content ${contentId} is incorrect.`;
      }
    }

    if (data.public === false) {
      return `Content ${contentId} is private.`;
    }

    if (typeof data.expire === "number") {
      return `Content ${contentId} has expired.`;
    }

    return `Content ${contentId} is not accessible.`;
  }

  protected static async getContentPage(
    id: string,
    accountToken: string,
    page: number,
    password?: string
  ) {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(this.pageSize),
      sortField: "createTime",
      sortDirection: "-1",
    });

    if (password) {
      params.set("password", this.hashPassword(password));
    }

    const requestHeaders = {
      ...this.getBaseHeaders(accountToken),
      "X-Website-Token": await this.generateWebsiteToken(accountToken),
      "X-BL": this.language,
    };

    const response = await this.fetchWithTimeout(
      `https://api.gofile.io/contents/${id}?${params.toString()}`,
      {
        method: "GET",
        headers: requestHeaders,
      }
    );

    const payload = await this.readJsonPayload<{
      status?: string;
      data?: GofileContentsResponse;
      metadata?: GofileContentMetadata;
    }>(response, `Content ${id} lookup`);

    if (payload?.status === "error-rateLimit" || response.status === 429) {
      throw new Error(RATE_LIMIT_MESSAGE);
    }

    if (!payload) {
      throw new GofileUnexpectedResponseError(response.status);
    }

    if (payload.status !== "ok" || !payload.data) {
      throw new Error(this.statusToMessage(payload.status ?? "unknown", id));
    }

    if (payload.data.canAccess === false) {
      throw new Error(this.accessErrorMessage(payload.data, id));
    }

    return {
      status: payload.status,
      data: payload.data,
      metadata: payload.metadata,
    };
  }

  protected static async parseLinksRecursively(
    id: string,
    accountToken: string,
    password?: string,
    visitedFolders = new Set<string>()
  ): Promise<string | null> {
    if (visitedFolders.has(id)) {
      return null;
    }

    visitedFolders.add(id);
    logger.log(`[Gofile] Fetching content ${id}`);

    const firstPage = await this.getContentPage(id, accountToken, 1, password);
    const totalPages = Math.max(1, firstPage.metadata?.totalPages ?? 1);
    const pages = [firstPage.data];

    for (let page = 2; page <= totalPages; page += 1) {
      logger.log(`[Gofile] Fetching content ${id} page ${page}/${totalPages}`);
      pages.push(
        (await this.getContentPage(id, accountToken, page, password)).data
      );
    }

    for (const content of pages) {
      if (content.type === "file") {
        return content.link ?? null;
      }

      if (content.type !== "folder") {
        throw new Error("Unsupported content type");
      }

      const children = Object.values(content.children ?? {});
      for (const child of children) {
        if (child.type === "file" && child.link) {
          logger.log(`[Gofile] Found file in content ${id}`);
          return child.link;
        }

        if (child.type === "folder") {
          if (child.canAccess === false) {
            logger.warn(`[Gofile] Skipping inaccessible folder ${child.id}`);
            continue;
          }

          const nestedLink = await this.parseLinksRecursively(
            child.id,
            accountToken,
            password,
            visitedFolders
          );

          if (nestedLink) {
            return nestedLink;
          }
        }
      }
    }

    return null;
  }

  protected static isLikelyTokenAuthError(error: unknown) {
    if (error instanceof GofileUnexpectedResponseError) {
      return error.isAuthStatus;
    }

    if (!(error instanceof Error)) {
      return false;
    }

    const message = error.message.toLowerCase();
    return (
      message.includes("invalid or expired") ||
      message.includes("notauthenticated") ||
      message.includes("wrongtoken") ||
      message.includes("badtoken") ||
      message.includes("notpremium") ||
      message.includes("denied access") ||
      message.includes("authorization")
    );
  }

  public static async getDownloadLink(id: string, password?: string) {
    logger.log(`[Gofile] Resolving download link for content ${id}`);

    let token = await this.authorize();
    let link: string | null;

    try {
      link = await this.parseLinksRecursively(id, token, password);
    } catch (error) {
      if (this.configuredToken || !this.isLikelyTokenAuthError(error)) {
        throw error;
      }

      logger.warn("[Gofile] Guest token rejected; refreshing and retrying");
      token = await this.authorize(true);
      link = await this.parseLinksRecursively(id, token, password);
    }

    if (!link) {
      throw new Error("No file links found in folder contents");
    }

    logger.log(`[Gofile] Download link resolved for content ${id}`);
    return link;
  }
}

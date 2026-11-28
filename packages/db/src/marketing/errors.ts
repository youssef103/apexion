/** The referenced snippet folder doesn't exist in this workspace. */
export class MarketingSnippetFolderNotFoundError extends Error {
  constructor() {
    super("The snippet folder doesn't exist in this workspace.");
    this.name = "MarketingSnippetFolderNotFoundError";
  }
}

/** The referenced social account doesn't exist in this workspace. */
export class MarketingSocialAccountNotFoundError extends Error {
  constructor() {
    super("The social account doesn't exist in this workspace.");
    this.name = "MarketingSocialAccountNotFoundError";
  }
}

/** The referenced ad account doesn't exist in this workspace. */
export class MarketingAdAccountNotFoundError extends Error {
  constructor() {
    super("The ad account doesn't exist in this workspace.");
    this.name = "MarketingAdAccountNotFoundError";
  }
}

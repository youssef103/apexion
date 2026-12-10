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

/** The referenced ad campaign doesn't exist in this workspace. */
export class MarketingAdCampaignNotFoundError extends Error {
  constructor() {
    super("The ad campaign doesn't exist in this workspace.");
    this.name = "MarketingAdCampaignNotFoundError";
  }
}

/** The referenced ad account doesn't exist in this workspace. */
export class MarketingAdAccountNotFoundError extends Error {
  constructor() {
    super("The ad account doesn't exist in this workspace.");
    this.name = "MarketingAdAccountNotFoundError";
  }
}

/** The referenced social category doesn't exist in this workspace. */
export class MarketingSocialCategoryNotFoundError extends Error {
  constructor() {
    super("The social category doesn't exist in this workspace.");
    this.name = "MarketingSocialCategoryNotFoundError";
  }
}

/** The post can't be edited in its current state, or the edit is invalid. */
export class MarketingSocialPostNotEditableError extends Error {
  constructor(message = "Only draft, scheduled or failed posts can be edited.") {
    super(message);
    this.name = "MarketingSocialPostNotEditableError";
  }
}

/** No pixel registered in this workspace, for that platform, has this id. */
export class MarketingAdPixelNotFoundError extends Error {
  constructor() {
    super("The pixel isn't registered in this workspace for that platform.");
    this.name = "MarketingAdPixelNotFoundError";
  }
}

import "server-only";
import { getWidget, replaceAgentAvatarKey } from "@systemcraft/db";
import {
  AGENT_AVATAR_MAX_BYTES,
  AvatarRejectedError,
  WidgetNotFoundError,
} from "@systemcraft/shared";
import {
  deleteProfileImage,
  deleteProfileImageQuietly,
  headProfileImage,
  isAgentAvatarKey,
  isAgentAvatarMimeType,
  presignAgentAvatarUpload,
} from "@/platform/storage/agent-avatar";
import { ownerProcedure } from "../procedures";
import { loadSavedWidgetSettings } from "./widget-settings";

const TOO_LARGE_MESSAGE = `Use an image under ${AGENT_AVATAR_MAX_BYTES / (1024 * 1024)} MB.`;
const WRONG_TYPE_MESSAGE = "Use a PNG, JPEG, WebP or GIF image.";
const MISSING_MESSAGE = "The upload didn't finish. Try again.";

async function swapAvatarKey(
  workspaceId: string,
  widgetId: string,
  key: string | null,
): Promise<void> {
  const result = await replaceAgentAvatarKey(workspaceId, widgetId, key);
  if (!result) {
    throw new WidgetNotFoundError();
  }
  if (result.previousKey && result.previousKey !== key) {
    await deleteProfileImageQuietly(result.previousKey);
  }
}

export const createAvatarUpload =
  ownerProcedure.widgetSettings.createAvatarUpload.handler(
    async ({ context, input }) => {
      if (!(await getWidget(context.workspaceId, input.widgetId))) {
        throw new WidgetNotFoundError();
      }
      if (!isAgentAvatarMimeType(input.contentType)) {
        throw new AvatarRejectedError({ message: WRONG_TYPE_MESSAGE });
      }
      if (input.size > AGENT_AVATAR_MAX_BYTES) {
        throw new AvatarRejectedError({ message: TOO_LARGE_MESSAGE });
      }
      return presignAgentAvatarUpload(
        context.workspaceId,
        input.contentType,
        input.size,
      );
    },
  );

export const confirmAvatarUpload =
  ownerProcedure.widgetSettings.confirmAvatarUpload.handler(
    async ({ context, input }) => {
      const { key } = input;
      if (!isAgentAvatarKey(context.workspaceId, key)) {
        throw new AvatarRejectedError();
      }

      const object = await headProfileImage(key);
      if (!object) {
        throw new AvatarRejectedError({ message: MISSING_MESSAGE });
      }
      if (object.size > AGENT_AVATAR_MAX_BYTES) {
        await deleteProfileImage(key);
        throw new AvatarRejectedError({ message: TOO_LARGE_MESSAGE });
      }
      if (!isAgentAvatarMimeType(object.contentType)) {
        await deleteProfileImage(key);
        throw new AvatarRejectedError({ message: WRONG_TYPE_MESSAGE });
      }

      await swapAvatarKey(context.workspaceId, input.widgetId, key);
      return loadSavedWidgetSettings(context.workspaceId, input.widgetId);
    },
  );

export const removeAvatar = ownerProcedure.widgetSettings.removeAvatar.handler(
  async ({ context, input }) => {
    await swapAvatarKey(context.workspaceId, input.widgetId, null);
    return loadSavedWidgetSettings(context.workspaceId, input.widgetId);
  },
);

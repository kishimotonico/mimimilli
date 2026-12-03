import { createToaster } from "@ark-ui/react/toast";

/** アプリで唯一のトースト置き場。表示は `GlobalToast`、発行は `useToast` だけが行う */
export const toaster = createToaster({
  placement: "bottom",
  max: 3,
  gap: 8,
  overlap: false,
});

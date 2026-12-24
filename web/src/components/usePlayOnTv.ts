import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { usePlay } from "../api";
import { notifyError, toaster } from "../toaster";
import { t } from "../i18n";

/** Lance un média sur Plex HTPC puis ouvre la télécommande. */
export function usePlayOnTv() {
  const play = usePlay();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return {
    pending: play.isPending ? play.variables : undefined,
    play: (ratingKey: string, resume: boolean) =>
      play.mutate(
        { ratingKey, resume },
        {
          onSuccess: () => {
            toaster.create({ type: "success", title: t("Lecture lancée sur la TV", "Playing on the TV"), duration: 2500 });
            void queryClient.invalidateQueries({ queryKey: ["player"] });
            navigate("/remote");
          },
          onError: notifyError,
        },
      ),
  };
}

import { Toaster as ChakraToaster, Portal, Toast, createToaster } from "@chakra-ui/react";
import { t } from "./i18n";

export const toaster = createToaster({ placement: "top", pauseOnPageIdle: true, max: 2 });

export function notifyError(error: unknown) {
  toaster.create({ type: "error", title: error instanceof Error ? error.message : t("Erreur", "Error"), duration: 4000 });
}

export function Toaster() {
  return (
    <Portal>
      <ChakraToaster toaster={toaster} insetInline={{ mdDown: "4" }} pt="env(safe-area-inset-top)">
        {(toast) => (
          <Toast.Root width={{ md: "sm" }} borderRadius="xl">
            <Toast.Indicator />
            <Toast.Title>{toast.title}</Toast.Title>
            <Toast.CloseTrigger />
          </Toast.Root>
        )}
      </ChakraToaster>
    </Portal>
  );
}

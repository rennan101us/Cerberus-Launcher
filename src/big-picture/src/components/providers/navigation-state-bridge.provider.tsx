import { NavigationService } from "../../services";
import { useNavigationStore } from "../../stores";
import { useEffect } from "react";

const navigation = NavigationService.getInstance();

export function NavigationStateBridge() {
  useEffect(() => {
    useNavigationStore.getState().syncFromService(navigation);

    let scheduled = false;
    let disposed = false;

    const unsubscribe = navigation.subscribe(() => {
      if (scheduled) return;
      scheduled = true;

      queueMicrotask(() => {
        scheduled = false;
        if (disposed) return;
        useNavigationStore.getState().syncFromService(navigation);
      });
    });

    return () => {
      disposed = true;
      unsubscribe();
    };
  }, []);

  return null;
}

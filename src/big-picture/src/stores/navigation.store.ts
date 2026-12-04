import { create } from "zustand";
import {
  type FocusLayer,
  NavigationService,
  type FocusNode,
  type FocusRegion,
  type NavigationDebugSnapshot,
} from "../services";

interface NavigationStoreSnapshot {
  currentFocusId: string | null;
  nodes: FocusNode[];
  regions: FocusRegion[];
  layers: FocusLayer[];
  debugSnapshot: NavigationDebugSnapshot;
}

interface NavigationStoreState extends NavigationStoreSnapshot {
  syncFromService: (navigation?: NavigationService) => void;
  syncFromSnapshot: (snapshot: NavigationStoreSnapshot) => void;
}

const navigation = NavigationService.getInstance();

const getSnapshotFromService = (
  source: NavigationService = navigation
): NavigationStoreSnapshot => ({
  currentFocusId: source.getCurrentFocusId(),
  nodes: source.getNodes(),
  regions: source.getRegions(),
  layers: source.getLayers(),
  debugSnapshot: source.getDebugSnapshot(),
});

export const useNavigationStore = create<NavigationStoreState>((set, get) => ({
  ...getSnapshotFromService(),

  syncFromService: (source = navigation) => {
    const prev = get();
    const nextFocusId = source.getCurrentFocusId();
    const nextNodes = source.getNodes();
    const nextRegions = source.getRegions();
    const nextLayers = source.getLayers();

    const nodesUnchanged =
      prev.nodes.length === nextNodes.length &&
      prev.nodes.every((n, i) => n === nextNodes[i]);
    const regionsUnchanged =
      prev.regions.length === nextRegions.length &&
      prev.regions.every((r, i) => r === nextRegions[i]);
    const layersUnchanged =
      prev.layers.length === nextLayers.length &&
      prev.layers.every((l, i) => l === nextLayers[i]);

    if (
      prev.currentFocusId === nextFocusId &&
      nodesUnchanged &&
      regionsUnchanged &&
      layersUnchanged
    ) {
      return;
    }

    set({
      currentFocusId: nextFocusId,
      nodes: nodesUnchanged ? prev.nodes : nextNodes,
      regions: regionsUnchanged ? prev.regions : nextRegions,
      layers: layersUnchanged ? prev.layers : nextLayers,
      debugSnapshot: source.getDebugSnapshot(),
    });
  },

  syncFromSnapshot: (snapshot) => {
    set(snapshot);
  },
}));

export function useNavigationIsFocused(id: string) {
  return useNavigationStore((state) => state.currentFocusId === id);
}

export function useNavigationDebugState() {
  const currentFocusId = useNavigationStore((state) => state.currentFocusId);
  const nodes = useNavigationStore((state) => state.nodes);
  const regions = useNavigationStore((state) => state.regions);
  const layers = useNavigationStore((state) => state.layers);
  const debugSnapshot = useNavigationStore((state) => state.debugSnapshot);

  return {
    currentFocusId,
    nodes,
    regions,
    layers,
    debugSnapshot,
  };
}

export function useNavigationSnapshot() {
  return useNavigationDebugState();
}

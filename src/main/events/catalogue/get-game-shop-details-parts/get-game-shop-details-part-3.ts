import { registerEvent } from "../../register-event";
import { getGameShopDetails } from "./get-game-shop-details-part-2";

registerEvent("getGameShopDetails", getGameShopDetails);

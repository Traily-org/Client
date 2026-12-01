import {
    act,
    fireEvent,
    render,
    renderHook,
    screen,
} from "@testing-library/react-native";
import { BackHandler } from "react-native";

import { setMapThreeD } from "../hooks/use-map-three-d";
import {
    setOfflineMapType,
    useOfflineMapType,
} from "../hooks/use-offline-map-type";
import { setOfflineNetwork } from "../hooks/use-offline-network";
import {
    closeOfflineOffer,
    getOfflineOffer,
    isTrailMapRequested,
    openOfflineOffer,
} from "../services/offline-offer";
import { OfflineMapOffer } from "./offline-map-offer";

const TRAIL = { id: "semnoz", name: "Tour du Semnoz" };

// The offline map type starts unchosen in each test file.
function freshOfflineType() {
    return renderHook(() => useOfflineMapType());
}

describe("OfflineMapOffer", () => {
    beforeEach(() => {
        setMapThreeD(true);
        setOfflineNetwork("wifi");
        act(() => closeOfflineOffer());
    });

    it("shows nothing without an offer", () => {
        render(<OfflineMapOffer />);
        expect(screen.queryByText("Carte hors ligne")).toBeNull();
    });

    it("asks for the base map the first time, with its size, then downloads", () => {
        const type = freshOfflineType();
        render(<OfflineMapOffer />);
        act(() => openOfflineOffer({ id: "first", name: "Premier sentier" }));

        // Each test file starts without a choice kept.
        expect(type.result.current).toBeNull();
        expect(screen.getByText("Premier sentier")).toBeTruthy();
        expect(
            screen.getByRole("radio", { name: "Relief, ≈ 50 Mo" }),
        ).toBeTruthy();
        expect(
            screen.getByText(/Relief 3D : \+ ≈ 30 Mo · Wi-Fi seulement/),
        ).toBeTruthy();
        // Nothing chosen yet: nothing to download.
        fireEvent.press(screen.getByRole("button", { name: "Télécharger" }));
        expect(isTrailMapRequested("first")).toBe(false);

        fireEvent.press(
            screen.getByRole("radio", { name: "Satellite, ≈ 100 à 150 Mo" }),
        );
        expect(
            screen.getByRole("radio", {
                name: "Satellite, ≈ 100 à 150 Mo",
                checked: true,
            }),
        ).toBeTruthy();
        fireEvent.press(screen.getByRole("button", { name: "Télécharger" }));
        expect(type.result.current).toBe("satellite");
        expect(isTrailMapRequested("first")).toBe(true);
        expect(getOfflineOffer()).toBeNull();
    });

    it("recalls the base map kept the next times", () => {
        act(() => setOfflineMapType("topo"));
        render(<OfflineMapOffer />);
        act(() => openOfflineOffer(TRAIL));

        expect(screen.queryByRole("radio")).toBeNull();
        expect(screen.getByText(/Modifiable dans Paramètres/)).toBeTruthy();
        fireEvent.press(screen.getByRole("button", { name: "Télécharger" }));
        expect(isTrailMapRequested("semnoz")).toBe(true);
    });

    it("leaves for later with the button or Android's back button", () => {
        act(() => setOfflineMapType("topo"));
        render(<OfflineMapOffer />);
        act(() => openOfflineOffer({ id: "later", name: "Plus tard" }));
        fireEvent.press(screen.getByRole("button", { name: "Plus tard" }));
        expect(getOfflineOffer()).toBeNull();
        expect(isTrailMapRequested("later")).toBe(false);

        const back = jest.spyOn(BackHandler, "addEventListener");
        act(() => openOfflineOffer({ id: "back", name: "Retour" }));
        const handler = back.mock.calls.at(-1)?.[1];
        act(() => {
            handler?.({} as never);
        });
        expect(getOfflineOffer()).toBeNull();
    });
});

import { act } from "@testing-library/react-native";
import { AppState } from "react-native";

import { flush } from "./spotify";

/** Call it before each test. Returns a way to send the app to the background. */
export function fakeAppState() {
  const listen = jest.spyOn(AppState, "addEventListener");
  return async (state: "active" | "inactive" | "background") => {
    await act(async () => {
      for (const [index, [type, listener]] of listen.mock.calls.entries()) {
        const { remove } = listen.mock.results[index]!.value;
        const isRemoved = jest.isMockFunction(remove) && remove.mock.calls[0];
        if (type === "change" && !isRemoved) listener(state);
      }
    });
    await flush();
  };
}

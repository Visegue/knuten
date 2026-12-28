import { act, renderHook } from "@testing-library/react-native";

import { useAnswer } from "@/spotify/use-answer";

jest.mock("@/spotify/use-while-shown", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    useWhileShown: ({ start, stop }: { start: () => void; stop: () => void }) =>
      useEffect(() => {
        start();
        return stop;
      }, [start, stop]),
  };
});

it("never returns an answer that belonged to another question", async () => {
  const returned: [string, unknown][] = [];
  let answerBo = () => {};
  const questions = {
    ada: async () => "Adas",
    // Slow, so that there is time to show something else first.
    bo: () => new Promise((resolve) => (answerBo = () => resolve("Bos"))),
  };
  const { rerender } = await renderHook(
    ({ name }: { name: keyof typeof questions }) => {
      const { answer } = useAnswer(questions[name], "fetch-devices");
      returned.push([name, answer]);
    },
    { initialProps: { name: "ada" } },
  );
  await act(async () => {});
  expect(returned.at(-1)).toEqual(["ada", "Adas"]);
  await rerender({ name: "bo" });
  await act(async () => {});
  expect(returned.at(-1)).toEqual(["bo", null]);
  await act(async () => answerBo());
  expect(returned.at(-1)).toEqual(["bo", "Bos"]);
  expect(returned).not.toContainEqual(["bo", "Adas"]);
});

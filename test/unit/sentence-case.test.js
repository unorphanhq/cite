import assert from "node:assert/strict";
import { test } from "node:test";
import { sentenceCase } from "../../src/lib/sentence-case.ts";

const same = (title) => [title, title];
const CASES = [
  ["Attention Is All You Need", "Attention is all you need"],
  ["The Structure of Scientific Revolutions", "The structure of scientific revolutions"],
  // The word after a colon, a question mark or a dash starts again. The one after "vs." does not.
  ["BERT: Pre-training of Deep Transformers", "BERT: Pre-training of deep transformers"],
  ["Is It True? Evidence From Birds—A Review", "Is it true? Evidence from birds—A review"],
  ["Aspirin vs. Placebo in Adults", "Aspirin vs. placebo in adults"],
  // Abbreviations, symbols and names with capitals inside.
  ["McDonald’s and the mRNA Vaccine in the U.S. Economy", "McDonald’s and the mRNA vaccine in the U.S. economy"],
  ["T-Cell Responses to COVID-19 in South Korea", "T-cell responses to COVID-19 in South Korea"],
  ["Vitamin A Deficiency in Sub-Saharan Africa", "Vitamin A deficiency in sub-Saharan Africa"],
  ["A Bird In The Hand Is Worth A Lot", "A bird in the hand is worth a lot"],
  ["Why I'm Not a Scientist", "Why I'm not a scientist"],
  ["Growth of <i>Escherichia coli</i> in Warm Water", "Growth of <i>Escherichia coli</i> in warm water"],
  ["Rising CO<sub>2</sub> Levels in French Cities", "Rising CO<sub>2</sub> levels in French cities"],
  ["Growth of Zinc on Mo-Gate Films in Covid Times", "Growth of zinc on Mo-gate films in Covid times"],
  ["C70. Surfactant Proteins", "C70. Surfactant proteins"],
  // Everything in capitals.
  ["EFFECTS OF SMOKING IN SOUTH KOREA: A REVIEW", "Effects of smoking in South Korea: A review"],
  // Already in sentence case, with names nobody could guess.
  same("Learning from Darwin's finches in Galápagos"),
  same("DNA"),
  same("Deep learning"),
  same("机器学习"),
  same(""),
];
test("titles in sentence case", () => {
  for (const [title, expected] of CASES) {
    assert.equal(sentenceCase(title), expected);
    assert.equal(sentenceCase(expected), expected, "a second time changes nothing");
  }
});

test("the abstract tells which words are names", () => {
  const abstract =
    "We compare Bayesian models with U-Net on the finches that Darwin saw. Networks help. Some networks do not.";
  assert.equal(
    sentenceCase("On Darwin's Finches: U-Net and Bayesian Networks", abstract),
    "On Darwin's finches: U-Net and Bayesian networks",
  );
  assert.equal(sentenceCase("DARWIN’S FINCHES ON THE U-NET", abstract), "Darwin’s finches on the U-Net");
});

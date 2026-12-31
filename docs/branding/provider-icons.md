# Provider marks in the model header

## Development review for #15

The header uses a bundled provider glyph to identify the configured service, alongside the selected model ID. Unknown services and failed image loads use the neutral AI fallback. The following checks concern public distribution. The repository licenses alone do not establish provider approval.

- [OpenAI brand guidance](https://openai.com/brand/) distinguishes the current Blossom from the previous version. Verify the bundled artwork against current assets before release.
- [Google Brand Resource Center](https://about.google/brand-resource-center/guidance/) provides guidance on permitted use and approval. Confirm the Gemini mark for this specific use.
- [DeepSeek Open Platform terms, section 5.2](https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html) address permission for brand features. Check permission before distributing a branded build.

This development change introduces no new provider artwork and makes no claim of endorsement or brand clearance.

Bundled monochrome marks identify the configured API provider, not PaperPeek endorsement or affiliation. Model names remain the actual configured IDs; no network image request is made. Unknown providers should use the neutral AI fallback, not an unrelated provider logo.

Sources (npm registry packages, unmodified SVGs):
- OpenAI: `simple-icons@13.21.0/icons/openai.svg`
- DeepSeek: `simple-icons@16.37.0/icons/deepseek.svg`
- Gemini: `simple-icons@16.37.0/icons/googlegemini.svg`

Simple Icons artwork is distributed under CC0 1.0 (`public/provider-icons/LICENSE.txt`). CC0 does not grant trademark rights; these marks are used solely for nominative provider identification. Review provider brand requirements before a public release. No release is made by this development change.

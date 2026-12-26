# AGENTS.md — AI Wardrobe & Personal Styling Assistant

> **Purpose:** This file is the product brief and working guide for Codex. Treat it as the source of truth when planning or implementing this project.  
> **Product promise:** Your wardrobe. Your style. Your AI stylist.

## 1. Product vision

Build an AI-powered personal wardrobe and styling application that helps people decide what to wear using clothes they already own.

A user photographs their clothes once. The application turns those photographs into an organised digital wardrobe by identifying garments, extracting useful attributes, and creating clean visual representations. The user can also add fashion inspiration from Pinterest or other image sources. The application learns the user's preferred aesthetics and recommends outfits based on:

- The user's actual wardrobe and item availability.
- Weather conditions throughout the day.
- The user's plans, activities, and occasion.
- Personal style preferences and saved inspiration.
- Previously worn outfits and feedback.
- Practical constraints such as laundry status and comfort.

The primary experience should be simple: the user opens the app in the morning and sees one strong outfit recommendation, with quick ways to swap an item or view alternatives.

This is not merely a clothing inventory. It is a **personal outfit decision engine**.

## 2. Problem statement

People can own many clothes and still default to the same hoodie or familiar combination because:

- They do not have a useful overview of everything they own.
- They struggle to imagine new combinations from existing items.
- They save outfits they like but do not know how to recreate them with their own clothes.
- They do not consistently account for weather, activities, or occasions.
- They repeat outfits and underuse parts of their wardrobe.
- Manually cataloguing clothing is tedious.

The application should reduce the time and effort needed to choose an outfit while helping users get more value from their existing wardrobe.

## 3. Product principles

1. **Use what the user owns first.** Do not turn the product into a shopping app.
2. **Recommendations must be wearable.** Weather, occasion, availability, and comfort matter as much as visual appeal.
3. **Personal taste beats generic fashion rules.** Learn from the user's saved inspiration, likes, rejections, and edits.
4. **Keep the user in control.** Every AI-generated garment label and recommendation should be editable or rejectable.
5. **Make onboarding low-friction.** Bulk upload and automatic processing should minimise manual data entry.
6. **Be honest about uncertainty.** Do not invent a fabric, brand, fit, or other attribute when the image does not provide enough evidence.
7. **Build the useful core before advanced visuals.** Reliable wardrobe data and good recommendations come before 3D reconstruction.
8. **Privacy by design.** Wardrobe photos, style profiles, and calendar information are personal data.

## 4. Target users and primary use cases

### Primary user

Someone who owns a reasonable amount of clothing, saves fashion inspiration, and wants practical daily outfit suggestions without having to plan outfits manually.

### Core use cases

- Digitise a wardrobe from photographs.
- Correct AI-detected clothing attributes.
- Browse and search owned clothes.
- Save or import an outfit inspiration image.
- Recreate an inspiration look using available wardrobe items.
- Get an outfit recommendation for today.
- Account for weather and planned activities.
- Swap one item without replacing the whole outfit.
- Save, wear, skip, or rate an outfit.
- Avoid repeating the same outfit too frequently.
- Mark garments as unavailable because they are in the laundry.

## 5. Main application areas

The navigation should be simple. The most important destinations are **Home**, **Wardrobe**, **Inspiration**, and **Saved Outfits**. Supporting areas can include **Style Profile**, **History**, and **Settings**.

### 5.1 Home — daily stylist

The home screen is the heart of the product. It should show:

- Today's recommended outfit.
- A visual preview of the outfit.
- The individual garments used.
- Current weather and relevant forecast information.
- The user's selected plans or calendar-derived occasion, when enabled.
- A short explanation of why the outfit was chosen.
- One or two alternative outfits.
- Fast actions: wear, save, swap an item, dislike, or generate another outfit.

Do not overwhelm the user with analytics or setup prompts on the home screen.

### 5.2 Wardrobe — digital clothing inventory

Users can upload one or multiple photographs. The application should process each image and create one or more draft garment records.

Support two capture paths:

- **Single-item capture:** one garment photographed clearly.
- **Batch capture:** multiple garments in one or more photographs, with AI-assisted detection and separation.

Batch capture should be convenient, but the system must not silently create incorrect or duplicate records when items overlap or are difficult to identify. Uncertain detections should be presented for user review.

Each wardrobe item should support the following fields where detectable or user-provided:

| Field | Examples |
|---|---|
| Name | Black zip hoodie |
| Category | Top, bottom, outerwear, footwear, accessory |
| Subcategory | Hoodie, T-shirt, jeans, bomber jacket |
| Main colour | Black, white, beige, olive |
| Secondary colours | White stripe, red graphic |
| Pattern | Plain, striped, checked, graphic |
| Material | Cotton, denim, leather, wool |
| Fit | Slim, regular, relaxed, oversized |
| Style tags | Streetwear, minimal, smart casual |
| Season | Spring, summer, autumn, winter, all-season |
| Warmth | Lightweight, medium, heavy |
| Formality | Casual, smart casual, formal |
| Image | Original photo and processed cutout |
| Availability | Available, laundry, archived |
| User notes | Free-form notes and custom tags |

Important data rules:

- Store AI-generated values separately from user-confirmed values where practical.
- Track confidence or uncertainty for inferred attributes.
- Allow users to edit all visible attributes.
- Do not infer a brand or material unless it is clear or supplied by the user.
- Preserve the original uploaded image.
- Avoid destructive image processing; generated cutouts are derived assets.
- Provide deletion for individual items and associated images.

Wardrobe features:

- Search by name and tags.
- Filter by category, colour, style, season, fit, and availability.
- Sort by recently added, most worn, or least worn.
- View item details and edit attributes.
- Mark items as in the laundry, available, or archived.

### 5.3 Inspiration — Pinterest and personal style

Users should be able to collect outfit inspiration and use it to shape recommendations.

Preferred inputs:

- Official Pinterest integration, if the necessary API access and permissions are available.
- User-supplied image uploads.
- A user-supplied image URL only when it can be accessed lawfully and reliably.

Do not scrape Pinterest or bypass its access controls. Do not assume that a Pinterest API permission is available. If official integration is not configured, provide a clear manual-upload workflow.

For each inspiration image, analyse visual features such as:

- Clothing categories and visible garment types.
- Main and accent colours.
- Silhouette and fit.
- Layering.
- Footwear and accessories.
- Overall aesthetic and formality.
- Possible occasion or season.

The user should be able to edit the analysis and organise images into boards or collections.

#### Recreate an inspiration outfit

This is a signature feature.

1. Analyse the saved inspiration image.
2. Extract its visible outfit components and style characteristics.
3. Search the user's wardrobe for exact or visually similar items.
4. Rank possible substitutes.
5. Build the closest practical outfit using available items.
6. Explain what matches and what differs.
7. Let the user replace any suggested garment.

The application must distinguish between an exact match and a visually similar substitute. It must not claim that the user owns a garment that is not in their wardrobe.

### 5.4 Outfit builder

Allow users to build an outfit manually from wardrobe items. Offer compatible suggestions as they add garments.

Users should be able to:

- Add or remove garments.
- Replace a single garment.
- Save an outfit.
- Add a name or occasion.
- Mark an outfit as worn.
- Compare outfit variations.

### 5.5 Outfit history

Store outfits that were recommended, saved, or marked as worn. Keep these states distinct.

Use history to:

- Reduce repetitive recommendations.
- Identify frequently worn combinations.
- Identify garments that are rarely used.
- Provide useful outfit rotation.
- Learn from the user's actual choices.

Do not assume that a recommended or displayed outfit was worn. Only update worn history after explicit user action.

### 5.6 Style profile

Create an evolving profile based on explicit preferences and user behaviour.

Potential preference dimensions:

- Preferred aesthetics, such as minimal, streetwear, smart casual, or monochrome.
- Preferred colours and colour combinations.
- Preferred fits and silhouettes.
- Preferred level of formality.
- Preferred layering.
- Preferred footwear and accessories.
- Items or styles the user dislikes.

Avoid forcing a user into one fixed style category. Preferences should be flexible and revisable. Explicit user settings should generally outweigh weak inferences from behaviour.

### 5.7 Settings and integrations

Allow users to manage:

- Location for weather, with permission.
- Temperature units.
- Preferred styles and fit.
- Weather sensitivity and comfort preferences.
- Calendar connection and permissions.
- Pinterest connection, where supported.
- Data export and account deletion.
- Notification preferences.

Calendar integration must be optional. Request only the permissions needed, and do not expose event details unnecessarily.

## 6. Outfit recommendation engine

The recommendation engine is the central product capability. Keep it as a distinct module or service so it can improve independently of image recognition and the user interface.

### 6.1 Recommendation inputs

The engine may use:

- Available wardrobe items.
- Garment attributes and confidence.
- User style profile.
- Saved inspiration features.
- Current weather and forecast for the relevant time and place.
- User-selected plans or permitted calendar information.
- Outfit history.
- User feedback.
- Laundry and availability status.

### 6.2 Hard constraints and soft preferences

Separate constraints from preferences.

**Hard constraints** should normally exclude an outfit:

- The garment is unavailable or in the laundry.
- The outfit is unsuitable for severe weather conditions.
- The combination does not meet the selected occasion's minimum requirements.
- A required category is missing when the user has explicitly required it.

**Soft preferences** should influence ranking rather than automatically exclude an outfit:

- Colour harmony.
- Personal style similarity.
- Pinterest inspiration similarity.
- Preferred silhouette.
- Outfit novelty.
- Garment rotation.
- Comfort preferences.

### 6.3 Candidate generation and scoring

Use a hybrid approach:

1. Generate candidate outfits from compatible wardrobe categories.
2. Remove candidates that violate hard constraints.
3. Score remaining candidates on style, colour, occasion, weather, inspiration similarity, availability, and rotation.
4. Rank the candidates.
5. Return the best recommendation and alternatives.
6. Explain the decision using facts available to the system.

An initial scoring model can use configurable weights. Do not hard-code arbitrary weights throughout the codebase. Keep weights in one place and make them easy to tune after testing.

Possible initial dimensions:

- Personal style compatibility.
- Garment and colour compatibility.
- Weather suitability.
- Occasion suitability.
- Inspiration similarity.
- Outfit variety and rotation.

The exact weightings are hypotheses, not established truths. Validate them through testing and user feedback.

### 6.4 Weather awareness

Use a weather provider through a backend abstraction. Consider:

- Temperature and feels-like temperature.
- Rain probability and precipitation.
- Wind.
- Forecast over the user's planned time outside.

Do not rely only on the weather at the time the app is opened. Do not recommend a heavy winter coat solely because it is cold at 7 a.m. if it will be warm later.

If weather data is unavailable, state that the recommendation is based on saved preferences and available wardrobe data rather than pretending to have current conditions.

### 6.5 Plans and occasions

Initially, users should be able to select or enter plans manually, such as:

- University or school.
- Office or workplace.
- Meeting.
- Date.
- Party.
- Gym.
- Casual outing.
- Travel.
- Formal event.

Calendar integration can be added later. When available, ask for user permission and avoid sending unnecessary personal calendar data to AI services.

### 6.6 Learning from feedback

Collect explicit feedback, for example:

- Like this outfit.
- Dislike this outfit.
- Too formal.
- Too casual.
- Do not like this colour.
- Do not want to wear this item.
- Already wore this combination.
- Swap this garment.

Feedback should update the user's preference profile or ranking signals in a transparent and reversible way. A single rejection should not permanently ban a garment or style.

## 7. Daily user journey

A successful daily journey should require very few actions:

1. The user opens the app.
2. The app displays today's weather and any relevant plan.
3. The app recommends one complete outfit from available wardrobe items.
4. The user views the outfit and the reason it was selected.
5. The user accepts it, marks it as worn, swaps an item, or views an alternative.
6. The app learns from the user's choice.

The default experience should be decisive, not a long list of twenty combinations. Provide alternatives without making the user do more work.

## 8. MVP scope

The MVP should prove one thing:

> Can the application reliably recommend outfits that the user wants to wear, using clothes they already own?

### Include in the MVP

- User account and basic profile.
- Manual single-item and batch image upload.
- AI-assisted garment detection and attribute tagging.
- Processed garment cutouts.
- User correction of garment information.
- Digital wardrobe catalogue.
- Manual entry of daily plans.
- Weather-aware outfit recommendations.
- Basic outfit compatibility and ranking.
- Outfit preview using wardrobe images.
- Single-item swapping.
- Save, like, dislike, and mark-as-worn actions.
- Basic outfit history.
- Manual inspiration-image upload and analysis.
- Basic inspiration-to-wardrobe matching.

### Defer until after the MVP

- Fully automated Pinterest board synchronisation.
- Complex or physically accurate 3D garment reconstruction.
- Advanced avatar generation and virtual try-on.
- Detailed body measurement features.
- Shopping marketplace and affiliate links.
- Advanced wardrobe analytics.
- Automatic calendar interpretation.
- Social feeds and public wardrobe profiles.

Do not let advanced 3D work delay the core experience. A clean 2D garment cutout and a useful outfit preview are sufficient for the first release.

## 9. Future roadmap

### Phase 1 — Foundation
- Inspect the repository and existing application.
- Confirm the stack and architecture before making major choices.
- Establish authentication, data model, storage, and navigation.
- Build the basic wardrobe interface and upload flow.

### Phase 2 — Wardrobe intelligence
- Add image processing and garment detection.
- Add structured garment attributes.
- Add confidence and review workflows.
- Implement searchable and editable wardrobe records.

### Phase 3 — Outfit engine
- Implement candidate generation.
- Implement compatibility checks and ranking.
- Build outfit previews.
- Add individual item swaps and alternatives.

### Phase 4 — Context awareness
- Integrate weather through a provider abstraction.
- Add manual daily plans and occasion selection.
- Add availability and laundry tracking.
- Improve weather and occasion constraints.

### Phase 5 — Inspiration and personalisation
- Add manual inspiration uploads.
- Analyse outfits and style characteristics.
- Match inspiration to owned items.
- Add a personal style profile and feedback learning.
- Investigate official Pinterest integration only after confirming API access and permitted use.

### Phase 6 — Retention and refinement
- Improve outfit rotation.
- Add richer history and usage insights.
- Evaluate recommendation acceptance and satisfaction.
- Tune ranking using observed feedback.

### Phase 7 — Advanced visualisation
- Explore 3D garment assets.
- Explore avatar-based outfit previews.
- Evaluate virtual try-on providers and technical feasibility.

## 10. Suggested architecture

The exact technology stack has not yet been selected. Do not assume a framework, cloud provider, database, or AI vendor without first inspecting the existing repository and discussing material trade-offs.

Keep the following responsibilities logically separate, even if the first implementation is a modular monolith:

- **Frontend:** screens, forms, navigation, image uploads, outfit previews, and user interactions.
- **Backend/API:** authentication, authorization, business rules, integrations, and orchestration.
- **Wardrobe domain:** garments, categories, attributes, availability, and image assets.
- **Image/vision pipeline:** upload validation, object detection, segmentation, attribute extraction, and derived images.
- **Inspiration analysis:** outfit decomposition, style features, and wardrobe matching.
- **Recommendation engine:** candidate generation, constraints, scoring, ranking, and explanations.
- **External integrations:** weather, Pinterest where permitted, and calendar where enabled.
- **Persistence:** relational application data and object storage for images.

### Architectural rules

- Keep external AI and weather services behind interfaces or adapters so providers can be changed.
- Do not call AI providers directly from UI components.
- Keep secrets on the server; never expose API keys in the frontend.
- Validate and limit uploaded file types and sizes.
- Use asynchronous/background processing for expensive image tasks when the chosen stack supports it.
- Track processing states such as `uploaded`, `processing`, `needs_review`, `ready`, and `failed`.
- Make image processing retryable and avoid creating duplicate wardrobe entries on retries.
- Keep recommendation logic testable without calling live AI services.
- Store enough metadata to explain why an outfit was recommended.
- Enforce user-level data isolation on every read and write.
- Add migrations for schema changes rather than relying on manual database edits.

## 11. Initial domain model

The implementation may adapt these entities to the selected stack, but it should preserve the underlying concepts.

### User
- id
- email or authentication provider identifier
- display name
- location or weather-location reference, if provided
- preferences
- created_at / updated_at

### WardrobeItem
- id
- user_id
- name
- category
- subcategory
- colours
- pattern
- material
- fit
- style_tags
- season_tags
- warmth
- formality
- availability_status
- original_image_asset_id
- processed_image_asset_id
- attribute_confidence
- user_confirmed_fields
- notes
- created_at / updated_at

### ImageAsset
- id
- user_id
- storage_key
- asset_type
- mime_type
- size
- processing_status
- created_at

### InspirationItem
- id
- user_id
- source_type
- source_reference, when permitted
- image_asset_id
- extracted_outfit_features
- style_tags
- user_notes
- created_at

### Outfit
- id
- user_id
- item_ids
- source_type (generated, inspiration, manual)
- occasion
- score breakdown
- explanation
- status (suggested, saved, worn, skipped)
- created_at

### OutfitFeedback
- id
- user_id
- outfit_id
- feedback_type
- optional item_id
- optional note
- created_at

### DailyContext
- id
- user_id
- date
- weather snapshot or reference
- selected activity / occasion
- optional forecast time window
- created_at

### StylePreference
- id
- user_id
- preference_key
- preference_value
- source (explicit, inferred)
- confidence
- updated_at

The final schema should define ownership, indexes, validation, and deletion behaviour. Avoid storing duplicate data when a relationship or reference is sufficient.

## 12. Privacy, security, and responsible AI

The application may process personal photographs, location, fashion preferences, and optional calendar data. Treat these as sensitive user data.

Requirements:

- Obtain consent for integrations and optional data access.
- Request only the permissions required for the selected feature.
- Make wardrobe images private by default.
- Enforce authorization and user-level data isolation.
- Allow users to edit and delete wardrobe items, inspiration, and account data.
- Provide a clear way to disconnect integrations.
- Do not use personal images to train models unless there is a separate, explicit, lawful basis and user consent.
- Avoid logging image contents, access tokens, or unnecessary personal data.
- Use secure transport and appropriate storage controls.
- Explain when an attribute or recommendation is uncertain.
- Do not present virtual try-on or generated imagery as a guarantee of garment fit.

### Pinterest-specific caution

Use official Pinterest APIs only where the app has the required access and the intended use is permitted by Pinterest's current terms and policies. Do not scrape Pins or boards, bypass access controls, or assume downloaded Pinterest images may be used for model training. Keep manual user uploads available as an alternative and ensure the user has the right to upload the images.

## 13. Quality requirements

The application should be:

- **Usable:** the daily recommendation is understandable at a glance.
- **Responsive:** wardrobe browsing and outfit previews work on supported mobile and desktop layouts.
- **Reliable:** upload and AI-processing failures have clear retry paths.
- **Explainable:** recommendations include concise, factual reasons.
- **Editable:** AI detections and style preferences can be corrected.
- **Private:** user data is not accessible to other users.
- **Maintainable:** domain logic is separated from UI and third-party integrations.
- **Testable:** recommendation logic and key business rules have automated tests.

Do not optimise only for a visually impressive demo. The system must work with a real user's imperfect photographs and incomplete wardrobe data.

## 14. Definition of done for the MVP

The MVP is ready for initial user testing when:

1. A user can create an account and access a private wardrobe.
2. A user can upload clothing images.
3. The system can create draft wardrobe items with AI-assisted attributes, or provide a graceful manual fallback if AI is unavailable.
4. The user can review, edit, and delete wardrobe items.
5. The wardrobe displays processed garment images where processing succeeds.
6. The user can select a daily activity or occasion.
7. The application can obtain weather data or clearly handle its absence.
8. The recommendation engine can generate complete outfits using only available wardrobe items.
9. The application can explain the principal reasons behind a recommendation.
10. The user can replace an individual item without losing the rest of the outfit.
11. The user can save, reject, and mark an outfit as worn.
12. The system does not record an outfit as worn without user confirmation.
13. A user can upload an inspiration image, review its analysis, and receive a wardrobe-based outfit suggestion.
14. Users cannot access another user's wardrobe, images, or history.
15. Key workflows have automated tests and clear failure states.

## 15. Instructions for Codex

Follow these working rules when making changes to this project.

### Before implementation

1. Inspect the repository, existing files, and current application state.
2. Read any existing `AGENTS.md`, README, package manifests, and project documentation.
3. Identify the existing framework, language, database, design system, and test commands.
4. Summarise the current architecture and identify what already exists.
5. Compare the repository against this product brief.
6. Propose a small, ordered implementation plan before making broad changes.
7. Do not replace an existing stack or restructure the project without a clear reason.

### During implementation

- Work in small, coherent increments.
- Prefer a working end-to-end vertical slice over many disconnected screens.
- Implement the MVP before advanced roadmap features.
- Reuse existing patterns and dependencies where sensible.
- Avoid unnecessary dependencies and premature microservices.
- Keep secrets and provider credentials out of source control.
- Add environment-variable examples without real credentials.
- Include loading, empty, error, and retry states.
- Validate user input and uploaded files.
- Add tests for business rules, especially wardrobe ownership, outfit availability, and recommendation constraints.
- Use mock providers or deterministic fixtures for tests; automated tests should not depend on paid or live AI APIs.
- Do not fabricate successful AI results when a provider is unavailable. Use an explicit mock/demo mode only when clearly labelled.
- Keep the interface accessible and responsive.
- Update project documentation when setup, environment variables, or workflows change.

### After each implementation increment

1. Run the relevant tests, linting, type checks, and build commands available in the repository.
2. Fix regressions introduced by the change.
3. Summarise what was implemented.
4. List important files changed.
5. State what was tested and what could not be tested.
6. Identify the next smallest useful increment.

### Do not do these things

- Do not attempt to implement the entire roadmap in one pass.
- Do not build 3D reconstruction before the core wardrobe and recommendation workflows work.
- Do not scrape Pinterest or bypass third-party platform permissions.
- Do not expose API secrets in client-side code.
- Do not silently invent garment attributes.
- Do not claim an outfit is weather-appropriate when weather data is missing.
- Do not mark an outfit as worn automatically.
- Do not create fake production integrations or pretend that unavailable services are connected.
- Do not discard existing project work merely to match a preferred architecture.

## 16. First task for Codex

**Start with repository discovery and an implementation proposal. Do not immediately generate the entire application.**

Please:

1. Inspect the repository and report its current structure and technology stack.
2. Identify existing functionality that can be reused.
3. Identify missing pieces relative to this brief.
4. Recommend a practical MVP architecture that fits the existing project.
5. Break the first development milestone into small tasks.
6. Recommend the first end-to-end vertical slice to implement.

The preferred first vertical slice is:

**Create a user wardrobe → upload a garment photo → create and review a wardrobe item → display it in the digital wardrobe.**

Once that workflow is reliable, proceed to AI-assisted tagging and outfit generation.

---

## Product summary

**Your wardrobe.** A private digital inventory of the clothes you own.

**Your inspiration.** A visual understanding of the outfits and aesthetics you love.

**Your context.** Weather, plans, occasions, and clothing availability.

**Your AI stylist.** A recommendation engine that combines all three and helps you decide what to wear every day.

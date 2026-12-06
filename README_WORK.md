# PIXEL WORLD — WORKING PROTOCOL

> Project: Pixel World  
> Type: Open-world MMORPG Sandbox  
> Visual Style: Isometric Pixel Art 2.5D  
> Target Platform: PC / Android  
> Repository: GitHub  
> Current Production Phase: P3 — Asset Pipeline & Animation

---

## 1. PROJECT OVERVIEW

Pixel World is a persistent open-world sandbox MMORPG.

Core directions:
- Isometric Pixel 2.5D world.
- Persistent world with expandable chunks.
- PvE / PvP / Co-op gameplay.
- Character progression and resource gathering.
- Building, crafting and land ownership.
- World Tree as the central hub.
- Expand the world progressively instead of generating too many maps at the beginning.

Development must prioritize modularity, performance, asset consistency and long-term maintainability.

## 2. AI & TOOL RESPONSIBILITIES

Each tool has a defined responsibility. Avoid overlapping work unnecessarily.

### GPT — Technical Architect & Reviewer

Responsibilities:
- Define technical requirements and implementation direction.
- Analyze architecture and project structure.
- Write specifications and implementation instructions.
- Identify bugs and propose corrections.
- Review Claude's implementation.
- Optimize existing systems and improve individual modules.
- Verify consistency between assets, manifests and runtime logic.

GPT does not independently replace the primary coding integration workflow.

### Claude — Lead Developer & Integration

Responsibilities:
- Primary code implementation.
- Integrate assets into the project.
- Implement gameplay systems and UI.
- Maintain project structure and dependencies.
- Resolve implementation errors.
- Integrate approved technical specifications.
- Consolidate completed modules into the main repository.

Claude must inspect existing files before modifying them.

### Gemini — Asset Generator

Responsibilities:
- Generate pixel-art assets.
- Character and NPC designs.
- Environment, structures and objects.
- VFX and visual elements.
- Maintain visual consistency across asset categories.

All generated assets must follow the project's pixel-art style and naming conventions.

### CapCut Pro — Animation Production

Responsibilities:
- Produce motion sequences for static assets.
- Create animation frames and visual effects.
- Prepare character and environmental motion.
- Export animation materials for subsequent processing.

CapCut is a production tool, not the runtime animation engine.

### Human Project Owner — Tester & Final Decision Maker

Responsibilities:
- Review visual quality.
- Test gameplay and interface.
- Verify actual behavior.
- Report bugs and unexpected results.
- Approve or reject proposed changes.
- Make final decisions about project direction and features.

No major architectural change should be accepted without project-owner approval.

---

## 3. DEVELOPMENT PIPELINE

Standard production flow:

1. GPT defines requirements and technical specifications.
2. Gemini generates required assets.
3. CapCut Pro produces animation materials.
4. Assets are reviewed and organized.
5. Claude integrates assets and implements code.
6. GPT reviews implementation and identifies issues.
7. Human project owner tests and accepts the result.
8. Approved changes are committed to GitHub.

Do not skip validation stages.

## 4. P3 — ASSET PIPELINE & ANIMATION

P3 focuses on asset organization, animation production and runtime integration.

### Asset directory

```text
assets/
├── master/
│   ├── characters/
│   ├── environment/
│   ├── objects/
│   ├── structures/
│   └── vfx/
│
├── animations/
│   └── characters/
│       ├── CHR_001_PLAYER/
│       ├── CHR_002_ELDER_MOSS/
│       └── CHR_003_FOREST_DEER/
│
├── processed/
└── sheets/
```

### Asset rules

- `master/`: Original source assets. Never overwrite original files during processing.
- `animations/`: Animation production materials organized by character or asset.
- `processed/`: Validated and optimized assets ready for integration.
- `sheets/`: Final sprite sheets used by the runtime.

### Animation pipeline

```text
Static Asset
    ↓
Animation Production (CapCut)
    ↓
Frame Extraction / Processing
    ↓
Frame Validation
    ↓
Sprite Sheet Generation
    ↓
WebP Export
    ↓
Runtime Integration
    ↓
Animation Testing
```

Runtime must prioritize processed sprite sheets in WebP format, rendered through Canvas where applicable.

Do not use WebM as the default runtime animation format.

### Character animation targets

- CHR_001_PLAYER
- CHR_002_ELDER_MOSS
- CHR_003_FOREST_DEER

Each character must be produced and validated independently.

Do not combine unrelated character animation sequences into one production task.

---

## 5. CODE DEVELOPMENT RULES

Claude must:

1. Inspect the current repository before implementation.
2. Preserve existing working functionality.
3. Avoid unnecessary dependencies.
4. Avoid duplicating existing modules.
5. Keep code modular and maintainable.
6. Separate asset data from gameplay logic.
7. Validate file paths and asset references.
8. Check performance on mobile devices.
9. Report changed files and implementation details.
10. Never claim a feature is complete without testing evidence.

GPT must review implementation against the original specification.

---

## 6. GIT & VERSION CONTROL

GitHub is the central source of truth.

Rules:
- Work on clearly defined modules.
- Commit completed and validated changes.
- Keep historical versions where necessary.
- Never overwrite a stable version without an approved change.
- Update CHANGELOG.md after meaningful changes.
- Keep documentation synchronized with actual implementation.

Suggested commit format:

```text
feat: add character animation system
fix: resolve sprite rendering issue
perf: optimize sprite sheet loading
refactor: reorganize asset pipeline
docs: update P3 documentation
```

---

## 7. TESTING & ACCEPTANCE

Every module must pass:

- Functional validation.
- Visual validation.
- Asset loading validation.
- File path validation.
- Performance checks.
- PC and Android compatibility checks where applicable.

A module is not considered complete merely because its code has been generated.

Acceptance requires actual testing and project-owner approval.

---

## 8. PROJECT OPERATING PRINCIPLES

1. Specification before implementation.
2. Reuse existing resources whenever possible.
3. Prefer free assets and tools.
4. Maintain consistent pixel-art proportions and style.
5. Build systems incrementally.
6. Avoid unnecessary architectural changes.
7. Prioritize mobile performance.
8. Preserve working functionality.
9. Document every important change.
10. Human project owner retains final approval authority.

---

## 9. DOCUMENTATION MAINTENANCE

All contributors must maintain relevant documentation.

- `README.md`: Project introduction and setup.
- `README_WORK.md`: Working protocol and tool responsibilities.
- `CHANGELOG.md`: Version history.
- `docs/`: Technical specifications, design documents and development status.

When a workflow, tool responsibility or technical architecture changes, update the relevant documentation.

---

**END OF WORKING PROTOCOL**

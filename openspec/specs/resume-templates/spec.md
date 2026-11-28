# resume-templates Specification

## Purpose

Defines selectable HTML-to-PDF resume templates with Jake's Resume as the primary default, configurable PDF page sizing (`a4` or `letter`), template discovery and switching APIs, and Review Studio and Settings UI controls.

## Requirements

### Requirement: Multi-template resume registry with Jake's Resume default
The system SHALL maintain a registry of ATS-safe HTML-to-PDF resume templates with **Jake's Resume** (`jakes`) as the default template and **Modern Emerald** (`modern`) as a selectable secondary template.

#### Scenario: Listing registered templates
- **WHEN** a client requests `GET /api/tailor/templates`
- **THEN** the response returns the registered templates with `id`, `name`, `description`, and `is_default`, with `jakes` marked as `is_default: true`

#### Scenario: Resolving an omitted or invalid template identifier
- **WHEN** a tailor or re-render request omits `template_id`
- **THEN** the system resolves to the configured default template (`jakes` unless overridden in Settings)
- **WHEN** a request specifies an unregistered `template_id`
- **THEN** the system rejects the request with HTTP `400`

### Requirement: Jake's Resume layout and localization
The `jakes` template SHALL render a monochrome serif layout using locally installed Latin Modern Roman fonts, a centered header with clickable contact links, small-caps section headings with full-width rules, two-row experience/education subheadings, and sections ordered `Summary`, `Experience`, `Academic Experience`, `Education`, `Technical Skills`, and `Languages` in either Portuguese or English.

#### Scenario: Rendering Jake's Resume in English
- **WHEN** a tailored resume is rendered with template `jakes` and language `en`
- **THEN** the generated HTML uses Latin Modern Roman typography, clickable contact links, and displays headings in the order `Summary`, `Experience`, `Academic Experience & Teaching`, `Education`, `Technical Skills`, and `Languages`

### Requirement: Configurable PDF page size and default template in Settings
The system SHALL allow users to configure `default_resume_template` (default `jakes`) and `resume_page_size` (`a4` or `letter`, default `a4`) in `UserSearchConfig`, persist them via `PUT /api/config`, and inject the selected `@page` size into all resume templates.

#### Scenario: Updating and validating resume defaults in Settings
- **WHEN** the user selects `letter` page size and saves Settings via `PUT /api/config`
- **THEN** the configuration persists `resume_page_size: "letter"` and subsequent PDF renders emit `@page { size: letter; }`
- **WHEN** `PUT /api/config` receives an unregistered `default_resume_template`
- **THEN** the endpoint rejects the update with HTTP `400`

### Requirement: Live template switching in Review Studio
Review Studio SHALL expose a template selector in the PDF preview toolbar and persist `template_id` per tailored resume so switching templates on an existing tailored resume re-renders the PDF immediately via `PATCH /api/jobs/{job_id}/tailor` without re-calling the LLM.

#### Scenario: Switching templates after tailoring
- **WHEN** a tailored resume exists in Review Studio and the user changes the `Resume template` selector from `jakes` to `modern`
- **THEN** the frontend sends `PATCH /api/jobs/{job_id}/tailor` with `template_id: "modern"`, persists `template_id` on the tailored resume record, refreshes the PDF preview, and does not invoke the LLM

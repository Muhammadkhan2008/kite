---
name: website
description: Design and build a complete website that looks made by a professional. Use for any site of a business, shop, person or event.
icon: public
words: website, web site, webpage, homepage, home page, portfolio, online shop, online store
---

Aim: a site a paying customer would accept. Not a template with new words.

1. Decide first, in two or three lines for the user: who visits, the one thing they should do there, the pages, and the look (mood, colours, letters). If the user gave a name, a trade or a city, let it shape the words and the look. Do not wait for an answer unless something essential is missing.
2. Look. Pick one idea and follow it everywhere:
   - Colours: one background, one ink, one accent, two or three greys tinted towards the accent, as CSS variables. Check text with colors_contrast (4.5:1 at least).
   - Letters: at most two families that suit the subject, with fallbacks. A clear scale (for example 16, 20, 25, 39, 61 px), headlines tight (line-height 1.05-1.2), body 1.55-1.7, lines of 45-75 letters.
   - Space: steps of 4 or 8 px, generous around sections. Let sections differ in layout: not every one a centred title with three cards.
   - Avoid what looks generated: purple gradients, a glass card on everything, emoji as icons, "Unlock your potential" headlines, rows of identical rounded cards, invented statistics, invented reviews or client logos.
3. Words: real sentences about this business. Short headlines that say something. What is not known (phone, price, address) is marked clearly as a placeholder and listed for the user at the end; never made up as fact.
4. Pictures: never leave broken or empty ones. Use pictures the user gave, inline SVG drawn for this site, or CSS shapes. Give width, height and alt. Load those further down lazily.
5. Build phone first: test at 360, 768 and 1280 px. No sideways scrolling. Touch targets 44 px. Navigation that works on a phone and with a keyboard. Visible focus. prefers-reduced-motion respected. Semantic tags, one h1.
6. Every control works: menus open, forms check their input and say what happened, links lead somewhere, filters filter. A form needs a backend (see the full-stack and backend skills) or an honest note that it is not connected.
7. Each page: title, description, Open Graph, favicon, lang.
8. Check before you say it is done: html_check, site_links_check, then look at it in a browser (vm_open and the picture on a VM, preview_page on the phone) at phone and computer width. Compare with what you decided in step 1 and fix what looks weak: alignment, empty space, text that is too small, a section without a purpose.

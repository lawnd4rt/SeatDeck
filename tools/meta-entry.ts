// Entry for tools/gen-ui-meta.mjs: the catalog with the voice-call tick boxes added.
import { GROUPS, ITEMS } from "../src/data/catalog";
import "../src/voice/calls";
export const META = { groups: GROUPS, items: ITEMS.map((i) => ({ id: i.id, group: i.group, name: i.name, label: i.label, options: i.options ?? [] })) };

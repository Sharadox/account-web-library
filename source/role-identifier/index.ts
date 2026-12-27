// The Index Role's identifier. Kept apart from the database's modules, which re-export them, so client pieces take them without kysely.

/**
 * The identifier of the server's Application's Index Role, which every account using it is given. A Role's identifier
 * is unique across every Application, so another Application's Index Role has its own (`platform-index`, `shop-index`),
 * and an Index Role is told by its type (`role_index`), never its identifier.
 */
export const INDEX_ROLE = "index";

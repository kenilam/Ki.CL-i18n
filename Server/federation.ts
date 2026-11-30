// Composition reads these links; the executable schema doesn't define their directives.
const LINKS = `extend schema
  @link(url: "https://specs.apollo.dev/federation/v2.7", import: ["@composeDirective"])
  @link(url: "https://ki-cl.com/auth/v1.0", import: ["@public", "@sessionless"])
  @composeDirective(name: "@public")
  @composeDirective(name: "@sessionless")`;

// Apollo Federation's subgraph field, which an api composes this service from. The SDL it answers leaves the field out.
const typeDefs = `type _Service { sdl: String }
extend type Query { _service: _Service! }`;

const subgraph = (sdl: string) => {
  return {
    typeDefs,
    resolvers: {
      Query: {
        _service: () => {
          return { sdl: `${LINKS}\n\n${sdl}` };
        },
      },
    },
  };
};

export { subgraph };

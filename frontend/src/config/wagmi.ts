import { createConfig } from "wagmi";
import { injected } from "wagmi/connectors";
import { createMonadTransport, monadTestnet } from "./monad";

export const wagmiConfig = createConfig({
  chains: [monadTestnet],
  connectors: [injected()],
  transports: {
    [monadTestnet.id]: createMonadTransport(),
  },
});

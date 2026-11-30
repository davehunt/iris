// PubNub is loaded lazily so mock mode and tests never pull it in.
export const createPubNubTransport = (config) => {
  let pubnub;
  return {
    kind: "pubnub",
    async connect(onMessage, onStatus) {
      const { default: PubNub } = await import("pubnub");
      pubnub = new PubNub(config.pubnub);
      pubnub.addListener({
        status: (event) => onStatus?.(event.category),
        message: (event) => onMessage(event.publisher, event.message),
      });
      pubnub.subscribe({ channels: config.devices.map((d) => `${d.id}_status`) });
    },
    publish: (id, message) => pubnub.publish({ channel: `${id}_control`, message }),
    close: () => pubnub?.unsubscribeAll(),
  };
};

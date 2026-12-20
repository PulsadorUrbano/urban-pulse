import { Text, View } from 'react-native';
import { Marker } from 'react-native-maps';

import type { ClusterItem } from '@/utils/map/incident-clusters';

export interface IncidentClusterMarkerProps {
  cluster: ClusterItem;
  onPress: (cluster: ClusterItem) => void;
}

// Por encima del punto azul de «mi ubicación»: en iOS (Apple Maps) `zIndex`
// fija `zPosition` y `zPriority` de la anotación, y 1000 es la prioridad máxima.
const CLUSTER_MARKER_Z_INDEX = 1000;

// Burbuja que agrupa varias incidencias cercanas y muestra cuántas son.
export function IncidentClusterMarker({ cluster, onPress }: IncidentClusterMarkerProps) {
  return (
    <Marker
      coordinate={{ latitude: cluster.latitude, longitude: cluster.longitude }}
      onPress={() => onPress(cluster)}
      tracksViewChanges={false}
      zIndex={CLUSTER_MARKER_Z_INDEX}
      accessibilityLabel={`${cluster.count} incidencias agrupadas`}>
      {/* Borde blanco para destacar sobre cualquier mapa. Con `tracksViewChanges`
          desactivado, el color de marca se fija al pintar el marcador. */}
      <View
        testID="incident-cluster-bubble"
        className="h-10 w-10 items-center justify-center rounded-full border-2 border-white bg-brand">
        <Text className="text-sm font-bold text-brand-foreground">{cluster.count}</Text>
      </View>
    </Marker>
  );
}

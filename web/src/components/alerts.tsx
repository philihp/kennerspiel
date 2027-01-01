import { useInstanceContext } from '@/context/InstanceContext'
import { CircleAlert, HouseIcon } from 'lucide-react'
import { map } from 'ramda'
import { ReactNode } from 'react'
import { PlayerDot } from './playerDot'
import { settlementPhase } from './settlementPhase'

const Alert = ({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) => (
  <div
    style={{
      float: 'right',
      maxWidth: 480,
      backgroundColor: 'rgba(82, 0, 57, 0.19)',
      borderRadius: 16,
      borderColor: 'rgba(82, 0, 57, 0.49)',
      borderWidth: 1,
      borderStyle: 'solid',
      padding: 8,
    }}
  >
    <div style={{ float: 'right' }}>{icon}</div>
    <h2>{title}</h2>
    {children}
  </div>
)

const SettlementAlert = () => {
  const { state } = useInstanceContext()
  const { config, frame, players } = state ?? {}
  const phase = config && frame && settlementPhase(config, frame)
  if (!phase) return <></>
  return (
    <Alert title={`Settlement Phase ${phase.round}`} icon={<HouseIcon size={24} />}>
      {config.players === 1 ? (
        <p>You can build one settlement.</p>
      ) : (
        <>
          <p>Each player can build one settlement, in turn order.</p>
          <p>
            Now: <PlayerDot color={players?.[phase.current]?.color} />
            {phase.upcoming.length > 0 && ' Next: '}
            {map(
              (index) => (
                <PlayerDot key={index} color={players?.[index]?.color} />
              ),
              phase.upcoming
            )}
          </p>
        </>
      )}
    </Alert>
  )
}

export const Alerts = () => {
  const { state } = useInstanceContext()
  return (
    <>
      {!state?.frame?.neutralBuildingPhase && <SettlementAlert />}
      {state?.frame?.neutralBuildingPhase && (
        <Alert
          title={`Settlement Phase ${state.frame.settlementRound}: Neutral Building`}
          icon={<CircleAlert size={24} />}
        >
          <p>
            Currently in a special phase where all unbuilt buildings can and must be built onto the neutral player
            board. Buildings can replace existing buildings, and afterward the player can issue a work contract to use
            any newly built building with the neutral player&apos;s prior, if available. Then the player can build one
            settlement.
          </p>
        </Alert>
      )}
    </>
  )
}

import PropTypes from "prop-types"
import * as m from "motion/react-m"
import cx from "clsx"

import * as styles from "./Tab.module.scss"

const Tab = ({
    isActive,
    onClick,
    label,
    icon,
    className = "",
    layoutDependency,
    ...rest
}) => (
    <m.div
        layout
        layoutDependency={layoutDependency}
        transition={{ type: "spring", stiffness: 800, damping: 50 }}
        {...rest}
        className={cx(styles.tab, isActive && styles.active, className)}
        onClick={onClick}
    >
        <m.div
            layout
            layoutDependency={layoutDependency}
            className={styles.icon}
        >
            {icon}
        </m.div>
        <m.span
            layout
            layoutDependency={layoutDependency}
            className={styles.label}
        >
            {label}
        </m.span>
    </m.div>
)

Tab.propTypes = {
    isActive: PropTypes.bool,
    onClick: PropTypes.func,
    label: PropTypes.string,
    icon: PropTypes.node,
    className: PropTypes.string,
    layoutDependency: PropTypes.string,
}

export default Tab
